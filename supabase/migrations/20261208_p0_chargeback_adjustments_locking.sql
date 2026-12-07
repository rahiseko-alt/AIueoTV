-- ============================================================================
-- AIUEO TV: P0 Chargeback Resolution, Adjustment Settlement & Close Locking
-- 1. Extend payout_adjustments with direction (debit/credit), chargeback_won,
--    settlement statuses (applied / recovered_externally / operator_absorbed),
--    and audit trail columns.
-- 2. Harden process_stripe_webhook_event():
--    - Resolve user_id via provider_charge_id / provider_invoice_id / customer_id
--      so real Stripe charge.dispute.created/closed payloads (without metadata.user_id)
--      always map to the exact member.
--    - Never record stripe_webhook_events or return 200 when user cannot be resolved;
--      return retryable unresolved_user so webhook route responds 500 for Stripe retry.
--    - Handle charge.dispute.closed (status = 'won') to restore revenue/credit adjustment.
--    - Acquire pg_advisory_xact_lock per billing_month to serialize with monthly close.
--    - Protect stripe_customer_id / stripe_subscription_id from stale event overwrites
--      and explicitly fail-closed on trialing / incomplete subscription states.
-- 3. Add close_monthly_payout_snapshot() RPC:
--    - Acquires the same per-month pg_advisory_xact_lock, re-verifies payment ledger
--      totals inside the lock, inserts monthly_payout_snapshots, and atomically marks
--      applied payout_adjustments as 'applied'.
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

-- 1. Extend payout_adjustments for debit/credit & full settlement lifecycle
alter table public.payout_adjustments
  add column if not exists direction text not null default 'debit';

alter table public.payout_adjustments
  add column if not exists applied_in_billing_month text;

alter table public.payout_adjustments
  add column if not exists applied_snapshot_id uuid references public.monthly_payout_snapshots(id) on delete set null;

alter table public.payout_adjustments
  add column if not exists resolution_note text;

alter table public.payout_adjustments
  add column if not exists resolved_by uuid references public.profiles(id) on delete set null;

alter table public.payout_adjustments
  add column if not exists resolved_at timestamptz;

alter table public.payout_adjustments
  drop constraint if exists payout_adjustments_direction_check;
alter table public.payout_adjustments
  add constraint payout_adjustments_direction_check
  check (direction in ('debit', 'credit'));

alter table public.payout_adjustments
  drop constraint if exists payout_adjustments_reason_check;
alter table public.payout_adjustments
  add constraint payout_adjustments_reason_check
  check (reason in ('post_close_refund', 'chargeback_dispute', 'chargeback_won'));

alter table public.payout_adjustments
  drop constraint if exists payout_adjustments_status_check;
alter table public.payout_adjustments
  add constraint payout_adjustments_status_check
  check (status in ('pending', 'applied', 'recovered_externally', 'operator_absorbed'));

create index if not exists idx_payout_adjustments_status_month
  on public.payout_adjustments (status, adjustment_billing_month);

-- 2. Replace process_stripe_webhook_event with hardened 14-arg signature (drop old 13-arg overload)
drop function if exists public.process_stripe_webhook_event(
  text, text, bigint, uuid, text, text, text, text, integer, integer, boolean, text, text
);

create or replace function public.process_stripe_webhook_event(
  p_event_id text,
  p_event_type text,
  p_event_created bigint,
  p_user_id uuid,
  p_customer_id text default null,
  p_subscription_id text default null,
  p_invoice_id text default null,
  p_charge_id text default null,
  p_amount_jpy integer default 0,
  p_cumulative_refunded_jpy integer default 0,
  p_is_full_refund boolean default false,
  p_subscription_status text default null,
  p_billing_month text default null,
  p_dispute_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id text := trim(coalesce(p_event_id, ''));
  v_event_type text := trim(coalesce(p_event_type, ''));
  v_inserted_event_id text;
  v_resolved_user_id uuid := p_user_id;
  v_profile public.profiles%rowtype;
  v_event_ts bigint := greatest(0, coalesce(p_event_created, 0));
  v_current_month_jst text := to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM');
  v_target_month text := coalesce(nullif(trim(p_billing_month), ''), v_current_month_jst);
  v_orig_month text;
  v_already_refunded bigint := 0;
  v_prior_disputed bigint := 0;
  v_refund_delta integer := 0;
  v_restore_amount integer := 0;
  v_should_update_status boolean := false;
  v_matches_current_sub boolean := true;
  v_can_overwrite_sub boolean := false;
  v_is_month_closed boolean := false;
  v_adjustment_recorded boolean := false;
begin
  if length(v_event_id) = 0 then
    raise exception 'invalid event_id';
  end if;

  if v_event_type not in (
    'checkout.session.completed',
    'invoice.paid',
    'invoice.payment_failed',
    'charge.refunded',
    'charge.dispute.created',
    'charge.dispute.closed',
    'customer.subscription.deleted',
    'customer.subscription.updated'
  ) then
    return jsonb_build_object('status', 'ignored', 'eventType', v_event_type);
  end if;

  -- Fast duplicate check before attempting resolution
  if exists (select 1 from public.stripe_webhook_events where event_id = v_event_id)
     or exists (select 1 from public.payment_transactions where provider_event_id = v_event_id) then
    return jsonb_build_object('status', 'duplicate', 'eventId', v_event_id);
  end if;

  -- Fallback user resolution inside PostgreSQL (handles charge.dispute.* without metadata.user_id)
  if v_resolved_user_id is null and nullif(trim(p_charge_id), '') is not null then
    select pt.user_id into v_resolved_user_id
    from public.payment_transactions pt
    where pt.provider_charge_id = trim(p_charge_id)
    order by (case when pt.status = 'paid' then 0 else 1 end), pt.created_at desc
    limit 1;
  end if;

  if v_resolved_user_id is null and nullif(trim(p_invoice_id), '') is not null then
    select pt.user_id into v_resolved_user_id
    from public.payment_transactions pt
    where pt.provider_invoice_id = trim(p_invoice_id)
    order by (case when pt.status = 'paid' then 0 else 1 end), pt.created_at desc
    limit 1;
  end if;

  if v_resolved_user_id is null and nullif(trim(p_customer_id), '') is not null then
    select pr.id into v_resolved_user_id
    from public.profiles pr
    where pr.stripe_customer_id = trim(p_customer_id)
    limit 1;
  end if;

  -- CRITICAL: Never mark an event as processed when the target user cannot be resolved.
  -- Returning unresolved_user (without inserting stripe_webhook_events) signals the webhook
  -- route to respond 500 so Stripe retries once prerequisite events arrive.
  if v_resolved_user_id is null then
    return jsonb_build_object(
      'status', 'unresolved_user',
      'retryable', true,
      'eventType', v_event_type
    );
  end if;

  -- Lock profile row first to serialize concurrent deliveries for the same user
  select * into v_profile
  from public.profiles
  where id = v_resolved_user_id
  for update;

  if not found then
    return jsonb_build_object(
      'status', 'unresolved_user',
      'retryable', true,
      'reason', 'profile_not_found',
      'eventType', v_event_type
    );
  end if;

  -- Atomic idempotency claim AFTER user existence is confirmed.
  insert into public.stripe_webhook_events (event_id, event_type, event_created)
  values (v_event_id, v_event_type, v_event_ts)
  on conflict (event_id) do nothing
  returning event_id into v_inserted_event_id;

  if v_inserted_event_id is null then
    return jsonb_build_object('status', 'duplicate', 'eventId', v_event_id);
  end if;

  v_should_update_status := (v_event_ts = 0 or v_event_ts >= coalesce(v_profile.stripe_last_event_created, 0));

  if v_event_type = 'checkout.session.completed' then
    update public.profiles
    set
      stripe_customer_id = case
        when v_should_update_status or stripe_customer_id is null
          then coalesce(nullif(trim(p_customer_id), ''), stripe_customer_id)
        else stripe_customer_id
      end,
      stripe_subscription_id = case
        when v_should_update_status or stripe_subscription_id is null
          then coalesce(nullif(trim(p_subscription_id), ''), stripe_subscription_id)
        else stripe_subscription_id
      end,
      subscription_status = case
        when p_subscription_status = 'active' and coalesce(p_amount_jpy, 0) > 0 and v_should_update_status
          then 'active'
        else subscription_status
      end,
      billing_source = case
        when p_subscription_status = 'active' and coalesce(p_amount_jpy, 0) > 0 and v_should_update_status
          then 'stripe'
        else billing_source
      end,
      stripe_last_event_created = case
        when p_subscription_status = 'active' and coalesce(p_amount_jpy, 0) > 0 and v_should_update_status
          then greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
        else stripe_last_event_created
      end
    where id = v_resolved_user_id;

    return jsonb_build_object('status', 'ok', 'eventType', v_event_type);
  end if;

  if v_event_type = 'invoice.paid' then
    if coalesce(p_amount_jpy, 0) <= 0 then
      return jsonb_build_object('status', 'ignored', 'reason', 'zero-amount-invoice');
    end if;

    -- Serialize payment recording with monthly close on the target billing month
    perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_target_month));

    insert into public.payment_transactions (
      user_id,
      provider,
      provider_event_id,
      provider_invoice_id,
      provider_charge_id,
      amount_jpy,
      status,
      billing_month
    ) values (
      v_resolved_user_id,
      'stripe',
      v_event_id,
      nullif(trim(p_invoice_id), ''),
      nullif(trim(p_charge_id), ''),
      greatest(0, p_amount_jpy),
      'paid',
      v_target_month
    )
    on conflict (provider_event_id) do nothing;

    update public.profiles
    set
      stripe_customer_id = case
        when v_should_update_status or stripe_customer_id is null
          then coalesce(nullif(trim(p_customer_id), ''), stripe_customer_id)
        else stripe_customer_id
      end,
      stripe_subscription_id = case
        when v_should_update_status or stripe_subscription_id is null
          then coalesce(nullif(trim(p_subscription_id), ''), stripe_subscription_id)
        else stripe_subscription_id
      end,
      subscription_status = case
        when v_should_update_status then 'active'
        else subscription_status
      end,
      billing_source = case
        when v_should_update_status then 'stripe'
        else billing_source
      end,
      stripe_last_event_created = case
        when v_should_update_status then greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
        else stripe_last_event_created
      end
    where id = v_resolved_user_id;

    return jsonb_build_object(
      'status', 'ok',
      'eventType', v_event_type,
      'amountJpy', greatest(0, p_amount_jpy),
      'billingMonth', v_target_month
    );
  end if;

  if v_event_type = 'invoice.payment_failed' then
    insert into public.payment_transactions (
      user_id,
      provider,
      provider_event_id,
      provider_invoice_id,
      provider_charge_id,
      amount_jpy,
      status,
      billing_month
    ) values (
      v_resolved_user_id,
      'stripe',
      v_event_id,
      nullif(trim(p_invoice_id), ''),
      nullif(trim(p_charge_id), ''),
      greatest(0, coalesce(p_amount_jpy, 0)),
      'failed',
      v_target_month
    )
    on conflict (provider_event_id) do nothing;

    return jsonb_build_object('status', 'ok', 'eventType', v_event_type);
  end if;

  if v_event_type in ('charge.refunded', 'charge.dispute.created') then
    if nullif(trim(p_invoice_id), '') is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_invoice_id = trim(p_invoice_id)
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;

      if v_orig_month is not null then
        v_target_month := v_orig_month;
      end if;
    elsif nullif(trim(p_charge_id), '') is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_charge_id = trim(p_charge_id)
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;

      if v_orig_month is not null then
        v_target_month := v_orig_month;
      end if;
    end if;

    -- Acquire per-month lock BEFORE writing payment_transactions and checking snapshot existence.
    -- Eliminates the race between monthly close and concurrent refund/chargeback webhooks.
    perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_target_month));

    if v_event_type = 'charge.dispute.created' then
      v_refund_delta := greatest(0, coalesce(p_amount_jpy, 0));
    else
      if nullif(trim(p_charge_id), '') is not null then
        select coalesce(sum(pt.amount_jpy), 0)::bigint into v_already_refunded
        from public.payment_transactions pt
        where pt.provider_charge_id = trim(p_charge_id)
          and pt.status = 'refunded';
      elsif nullif(trim(p_invoice_id), '') is not null then
        select coalesce(sum(pt.amount_jpy), 0)::bigint into v_already_refunded
        from public.payment_transactions pt
        where pt.provider_invoice_id = trim(p_invoice_id)
          and pt.status = 'refunded';
      end if;
      v_refund_delta := greatest(0, greatest(0, coalesce(p_cumulative_refunded_jpy, 0)) - v_already_refunded::integer);
    end if;

    if v_refund_delta > 0 then
      insert into public.payment_transactions (
        user_id,
        provider,
        provider_event_id,
        provider_invoice_id,
        provider_charge_id,
        amount_jpy,
        status,
        billing_month
      ) values (
        v_resolved_user_id,
        'stripe',
        v_event_id,
        nullif(trim(p_invoice_id), ''),
        nullif(trim(p_charge_id), ''),
        v_refund_delta,
        'refunded',
        v_target_month
      )
      on conflict (provider_event_id) do nothing;

      select exists (
        select 1 from public.monthly_payout_snapshots where billing_month = v_target_month
      ) into v_is_month_closed;

      if v_is_month_closed then
        insert into public.payout_adjustments (
          original_billing_month,
          adjustment_billing_month,
          user_id,
          provider_event_id,
          direction,
          reason,
          amount_jpy,
          status
        ) values (
          v_target_month,
          v_current_month_jst,
          v_resolved_user_id,
          v_event_id,
          'debit',
          case when v_event_type = 'charge.dispute.created' then 'chargeback_dispute' else 'post_close_refund' end,
          v_refund_delta,
          'pending'
        )
        on conflict (provider_event_id) do nothing;
        v_adjustment_recorded := true;
      end if;
    end if;

    v_matches_current_sub := (
      nullif(trim(p_subscription_id), '') is null
      or v_profile.stripe_subscription_id is null
      or v_profile.stripe_subscription_id = trim(p_subscription_id)
    );

    if (v_event_type = 'charge.dispute.created' or coalesce(p_is_full_refund, false))
       and v_profile.billing_source = 'stripe'
       and v_matches_current_sub
       and v_should_update_status then
      update public.profiles
      set
        subscription_status = 'canceled',
        stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
      where id = v_resolved_user_id;
    end if;

    return jsonb_build_object(
      'status', 'ok',
      'eventType', v_event_type,
      'userId', v_resolved_user_id,
      'refundDeltaJpy', v_refund_delta,
      'billingMonth', v_target_month,
      'adjustmentRecorded', v_adjustment_recorded
    );
  end if;

  if v_event_type = 'charge.dispute.closed' then
    if coalesce(nullif(trim(p_dispute_status), ''), '') <> 'won' then
      -- Dispute lost or closed without restoration: debit was already recorded on charge.dispute.created
      return jsonb_build_object(
        'status', 'ok',
        'eventType', v_event_type,
        'disputeStatus', coalesce(p_dispute_status, 'unknown'),
        'restoredAmountJpy', 0
      );
    end if;

    if nullif(trim(p_charge_id), '') is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_charge_id = trim(p_charge_id)
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;

      if v_orig_month is not null then
        v_target_month := v_orig_month;
      end if;

      select coalesce(sum(pt.amount_jpy), 0)::bigint into v_prior_disputed
      from public.payment_transactions pt
      where pt.provider_charge_id = trim(p_charge_id)
        and pt.status = 'refunded';
    end if;

    perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_target_month));

    if v_prior_disputed > 0 then
      v_restore_amount := least(greatest(0, coalesce(p_amount_jpy, 0)), v_prior_disputed::integer);
    else
      v_restore_amount := greatest(0, coalesce(p_amount_jpy, 0));
    end if;

    if v_restore_amount > 0 then
      select exists (
        select 1 from public.monthly_payout_snapshots where billing_month = v_target_month
      ) into v_is_month_closed;

      if v_is_month_closed then
        insert into public.payout_adjustments (
          original_billing_month,
          adjustment_billing_month,
          user_id,
          provider_event_id,
          direction,
          reason,
          amount_jpy,
          status
        ) values (
          v_target_month,
          v_current_month_jst,
          v_resolved_user_id,
          v_event_id,
          'credit',
          'chargeback_won',
          v_restore_amount,
          'pending'
        )
        on conflict (provider_event_id) do nothing;
        v_adjustment_recorded := true;
      else
        insert into public.payment_transactions (
          user_id,
          provider,
          provider_event_id,
          provider_invoice_id,
          provider_charge_id,
          amount_jpy,
          status,
          billing_month
        ) values (
          v_resolved_user_id,
          'stripe',
          v_event_id,
          nullif(trim(p_invoice_id), ''),
          nullif(trim(p_charge_id), ''),
          v_restore_amount,
          'paid',
          v_target_month
        )
        on conflict (provider_event_id) do nothing;
      end if;
    end if;

    return jsonb_build_object(
      'status', 'ok',
      'eventType', v_event_type,
      'disputeStatus', 'won',
      'userId', v_resolved_user_id,
      'restoredAmountJpy', v_restore_amount,
      'billingMonth', v_target_month,
      'adjustmentRecorded', v_adjustment_recorded
    );
  end if;

  if v_event_type in ('customer.subscription.deleted', 'customer.subscription.updated') then
    if not v_should_update_status then
      return jsonb_build_object('status', 'ignored_stale_event', 'eventType', v_event_type);
    end if;

    v_matches_current_sub := (
      nullif(trim(p_subscription_id), '') is null
      or v_profile.stripe_subscription_id is null
      or v_profile.stripe_subscription_id = trim(p_subscription_id)
    );

    -- Fail-closed on deleted / past_due / canceled / unpaid / incomplete_expired
    if (v_event_type = 'customer.subscription.deleted'
        or p_subscription_status in ('past_due', 'canceled', 'unpaid', 'incomplete_expired'))
       and v_profile.billing_source = 'stripe'
       and v_matches_current_sub then
      update public.profiles
      set
        subscription_status = 'canceled',
        stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
      where id = v_resolved_user_id;
    elsif p_subscription_status in ('trialing', 'incomplete') then
      -- Explicit fail-closed policy: never grant paid access before actual payment clears.
      if v_matches_current_sub then
        update public.profiles
        set
          stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
        where id = v_resolved_user_id;
      end if;
      return jsonb_build_object(
        'status', 'ok',
        'eventType', v_event_type,
        'subscriptionStatus', p_subscription_status,
        'accessGranted', false
      );
    elsif p_subscription_status = 'active' then
      -- Only switch subscription ID if it matches current sub, user is not currently active,
      -- or the event is strictly newer than the last recorded event.
      v_can_overwrite_sub := (
        v_matches_current_sub
        or v_profile.subscription_status <> 'active'
        or (v_event_ts > coalesce(v_profile.stripe_last_event_created, 0))
      );

      if not v_can_overwrite_sub then
        return jsonb_build_object('status', 'ignored_mismatched_subscription', 'eventType', v_event_type);
      end if;

      update public.profiles
      set
        subscription_status = 'active',
        billing_source = 'stripe',
        stripe_customer_id = coalesce(nullif(trim(p_customer_id), ''), stripe_customer_id),
        stripe_subscription_id = coalesce(nullif(trim(p_subscription_id), ''), stripe_subscription_id),
        stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
      where id = v_resolved_user_id;
    end if;

    return jsonb_build_object('status', 'ok', 'eventType', v_event_type);
  end if;

  return jsonb_build_object('status', 'ignored', 'eventType', v_event_type);
end;
$$;

revoke all on function public.process_stripe_webhook_event(
  text, text, bigint, uuid, text, text, text, text, integer, integer, boolean, text, text, text
) from public, anon, authenticated;
grant execute on function public.process_stripe_webhook_event(
  text, text, bigint, uuid, text, text, text, text, integer, integer, boolean, text, text, text
) to service_role;

-- 3. Atomic monthly payout close RPC (serialized with payment/refund webhooks via advisory lock)
create or replace function public.close_monthly_payout_snapshot(
  p_billing_month text,
  p_expected_paid_jpy integer,
  p_expected_refunded_jpy integer,
  p_active_paid_members integer,
  p_total_revenue_jpy integer,
  p_player_pool_jpy integer,
  p_referrer_pool_jpy integer,
  p_operator_pool_jpy integer,
  p_breakdown jsonb,
  p_closed_by uuid,
  p_applied_adjustment_ids uuid[] default '{}'::uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month text := trim(coalesce(p_billing_month, ''));
  v_actual_paid_jpy integer := 0;
  v_actual_refunded_jpy integer := 0;
  v_pending_adj_count integer := 0;
  v_snapshot public.monthly_payout_snapshots%rowtype;
begin
  if v_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'invalid billing_month: %', v_month;
  end if;

  -- Serialize with process_stripe_webhook_event() on the exact same billing month
  perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_month));

  if exists (select 1 from public.monthly_payout_snapshots where billing_month = v_month) then
    return jsonb_build_object('status', 'already_closed', 'billingMonth', v_month);
  end if;

  -- Re-verify authoritative payment_transactions paid & refunded totals inside the lock
  select
    coalesce(sum(amount_jpy) filter (where status = 'paid'), 0)::integer,
    coalesce(sum(amount_jpy) filter (where status = 'refunded'), 0)::integer
  into v_actual_paid_jpy, v_actual_refunded_jpy
  from public.payment_transactions
  where billing_month = v_month
    and status in ('paid', 'refunded');

  if v_actual_paid_jpy <> coalesce(p_expected_paid_jpy, 0)
     or v_actual_refunded_jpy <> coalesce(p_expected_refunded_jpy, 0) then
    return jsonb_build_object(
      'status', 'concurrent_payment_change',
      'expectedPaidJpy', coalesce(p_expected_paid_jpy, 0),
      'actualPaidJpy', v_actual_paid_jpy,
      'expectedRefundedJpy', coalesce(p_expected_refunded_jpy, 0),
      'actualRefundedJpy', v_actual_refunded_jpy
    );
  end if;

  -- Lock and verify all adjustments to be applied are still pending
  if coalesce(array_length(p_applied_adjustment_ids, 1), 0) > 0 then
    perform 1
    from public.payout_adjustments
    where id = any(p_applied_adjustment_ids)
      and status = 'pending'
    for update;
    get diagnostics v_pending_adj_count = row_count;

    if v_pending_adj_count <> array_length(p_applied_adjustment_ids, 1) then
      return jsonb_build_object(
        'status', 'concurrent_adjustment_change',
        'expectedCount', array_length(p_applied_adjustment_ids, 1),
        'actualPendingCount', v_pending_adj_count
      );
    end if;
  end if;

  insert into public.monthly_payout_snapshots (
    billing_month,
    active_paid_members,
    total_revenue_jpy,
    player_pool_jpy,
    referrer_pool_jpy,
    operator_pool_jpy,
    breakdown,
    closed_by
  ) values (
    v_month,
    greatest(0, coalesce(p_active_paid_members, 0)),
    greatest(0, coalesce(p_total_revenue_jpy, 0)),
    greatest(0, coalesce(p_player_pool_jpy, 0)),
    greatest(0, coalesce(p_referrer_pool_jpy, 0)),
    greatest(0, coalesce(p_operator_pool_jpy, 0)),
    coalesce(p_breakdown, '{}'::jsonb),
    p_closed_by
  )
  returning * into v_snapshot;

  if coalesce(array_length(p_applied_adjustment_ids, 1), 0) > 0 then
    update public.payout_adjustments
    set
      status = 'applied',
      applied_in_billing_month = v_month,
      applied_snapshot_id = v_snapshot.id,
      resolved_by = p_closed_by,
      resolved_at = now()
    where id = any(p_applied_adjustment_ids)
      and status = 'pending';
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'snapshot', to_jsonb(v_snapshot)
  );
end;
$$;

revoke all on function public.close_monthly_payout_snapshot(
  text, integer, integer, integer, integer, integer, integer, integer, jsonb, uuid, uuid[]
) from public, anon, authenticated;
grant execute on function public.close_monthly_payout_snapshot(
  text, integer, integer, integer, integer, integer, integer, integer, jsonb, uuid, uuid[]
) to service_role;

commit;
