-- ============================================================================
-- AIUEO TV: P0/P1 Billing Atomicity, Dispute State Machine, Delayed Payments
--           & Unrecovered Shortfall Carryover Migration
-- 1. Atomic Stripe Checkout Session slot reservation (reserve / finalize / release)
--    with per-user advisory lock + Idempotency-Key persistence (4-1 Critical).
-- 2. Embed admin_audit_logs INSERT inside close_monthly_payout_snapshot() so
--    audit failure atomically rolls back snapshot + applied adjustments (4-2 Critical).
-- 3. Post-close delayed payment (invoice.paid on closed month) automatically
--    records a 'credit' payout_adjustment (reason = 'post_close_payment') (4-3 High).
-- 4. Unrecovered shortfall carryover: close_monthly_payout_snapshot() atomically
--    creates per-recipient 'carryover_shortfall' debit adjustments for next month (4-4 High).
-- 5. Dedicated stripe_disputes state table keyed by dispute_id + strict separation
--    between normal refunds and chargebacks (refund_source) to prevent over-restoration
--    under out-of-order Stripe webhooks (4-5 High).
-- 6. Stripe Basil (2025+) compatibility via provider_payment_intent_id lookup (N1),
--    protect active current month when refunding an older month (N2), and preserve
--    distinct 'past_due' profile status on payment failure webhooks.
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

-- 1. Extend stripe_checkout_sessions for atomic reservation & idempotency
alter table public.stripe_checkout_sessions
  add column if not exists status text not null default 'open';

alter table public.stripe_checkout_sessions
  add column if not exists idempotency_key text;

alter table public.stripe_checkout_sessions
  add column if not exists locked_until timestamptz;

alter table public.stripe_checkout_sessions
  drop constraint if exists stripe_checkout_sessions_status_check;
alter table public.stripe_checkout_sessions
  add constraint stripe_checkout_sessions_status_check
  check (status in ('pending', 'open'));

create or replace function public.reserve_stripe_checkout_slot(
  p_user_id uuid,
  p_price_id text,
  p_lock_seconds integer default 60
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.stripe_checkout_sessions%rowtype;
  v_reservation_id text;
  v_idem_key text;
  v_lock_until timestamptz := now() + make_interval(secs => greatest(10, least(coalesce(p_lock_seconds, 60), 300)));
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;

  perform pg_advisory_xact_lock(hashtext('aiueotv_checkout_user:' || p_user_id::text));

  select * into v_existing
  from public.stripe_checkout_sessions
  where user_id = p_user_id
  for update;

  if found then
    if v_existing.status = 'open' then
      return jsonb_build_object(
        'status', 'existing_open',
        'sessionId', v_existing.session_id,
        'checkoutUrl', v_existing.checkout_url,
        'priceId', v_existing.price_id,
        'expiresAt', v_existing.expires_at
      );
    end if;

    if v_existing.status = 'pending' and v_existing.locked_until is not null and v_existing.locked_until > now() then
      return jsonb_build_object(
        'status', 'in_progress',
        'lockedUntil', v_existing.locked_until
      );
    end if;

    -- Stale/expired pending reservation: clear and take over
    delete from public.stripe_checkout_sessions where user_id = p_user_id;
  end if;

  v_reservation_id := 'pending:' || gen_random_uuid()::text;
  v_idem_key := 'checkout:' || p_user_id::text || ':' || gen_random_uuid()::text;

  insert into public.stripe_checkout_sessions (
    user_id,
    session_id,
    checkout_url,
    price_id,
    expires_at,
    status,
    idempotency_key,
    locked_until
  ) values (
    p_user_id,
    v_reservation_id,
    '',
    coalesce(nullif(trim(p_price_id), ''), 'unknown'),
    v_lock_until,
    'pending',
    v_idem_key,
    v_lock_until
  );

  return jsonb_build_object(
    'status', 'reserved',
    'reservationId', v_reservation_id,
    'idempotencyKey', v_idem_key,
    'lockedUntil', v_lock_until
  );
end;
$$;

revoke all on function public.reserve_stripe_checkout_slot(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_stripe_checkout_slot(uuid, text, integer) to service_role;

create or replace function public.finalize_stripe_checkout_slot(
  p_user_id uuid,
  p_reservation_id text,
  p_session_id text,
  p_checkout_url text,
  p_price_id text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('aiueotv_checkout_user:' || p_user_id::text));

  update public.stripe_checkout_sessions
  set
    session_id = trim(p_session_id),
    checkout_url = trim(p_checkout_url),
    price_id = coalesce(nullif(trim(p_price_id), ''), price_id),
    expires_at = coalesce(p_expires_at, now() + interval '24 hours'),
    status = 'open',
    locked_until = null
  where user_id = p_user_id
    and session_id = trim(p_reservation_id)
    and status = 'pending';

  get diagnostics v_updated = row_count;

  if v_updated = 0 then
    return jsonb_build_object('status', 'reservation_mismatch');
  end if;

  return jsonb_build_object('status', 'ok', 'sessionId', trim(p_session_id));
end;
$$;

revoke all on function public.finalize_stripe_checkout_slot(uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.finalize_stripe_checkout_slot(uuid, text, text, text, text, timestamptz) to service_role;

create or replace function public.release_stripe_checkout_slot(
  p_user_id uuid,
  p_expected_session_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('aiueotv_checkout_user:' || p_user_id::text));

  if nullif(trim(p_expected_session_id), '') is not null then
    delete from public.stripe_checkout_sessions
    where user_id = p_user_id
      and session_id = trim(p_expected_session_id);
  else
    delete from public.stripe_checkout_sessions
    where user_id = p_user_id;
  end if;

  get diagnostics v_deleted = row_count;
  return jsonb_build_object('status', 'ok', 'deleted', v_deleted);
end;
$$;

revoke all on function public.release_stripe_checkout_slot(uuid, text) from public, anon, authenticated;
grant execute on function public.release_stripe_checkout_slot(uuid, text) to service_role;

-- 2. Extend payment_transactions for Stripe Basil (payment_intent) & refund_source separation
alter table public.payment_transactions
  add column if not exists provider_payment_intent_id text;

alter table public.payment_transactions
  add column if not exists refund_source text;

alter table public.payment_transactions
  drop constraint if exists payment_transactions_refund_source_check;
alter table public.payment_transactions
  add constraint payment_transactions_refund_source_check
  check (refund_source is null or refund_source in ('refund', 'chargeback'));

create index if not exists idx_payment_transactions_payment_intent_id
  on public.payment_transactions (provider_payment_intent_id)
  where provider_payment_intent_id is not null;

-- 3. Dedicated Stripe Disputes state table (dispute_id keyed state machine)
create table if not exists public.stripe_disputes (
  dispute_id text primary key,
  charge_id text not null,
  payment_intent_id text,
  user_id uuid references public.profiles(id) on delete set null,
  billing_month text not null,
  amount_jpy integer not null default 0 check (amount_jpy >= 0),
  status text not null check (status in ('created', 'won', 'lost', 'warning_closed')),
  debited_jpy integer not null default 0 check (debited_jpy >= 0),
  restored_jpy integer not null default 0 check (restored_jpy >= 0),
  created_event_id text,
  closed_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_stripe_disputes_charge_id
  on public.stripe_disputes (charge_id);

alter table public.stripe_disputes enable row level security;
revoke all on table public.stripe_disputes from public, anon, authenticated;
grant select, insert, update, delete on table public.stripe_disputes to service_role;

-- 4. Extend payout_adjustments for delayed payments & per-recipient shortfall carryover
alter table public.payout_adjustments
  add column if not exists target_recipient_id uuid references public.profiles(id) on delete set null;

alter table public.payout_adjustments
  add column if not exists target_recipient_type text;

alter table public.payout_adjustments
  add column if not exists source_snapshot_id uuid references public.monthly_payout_snapshots(id) on delete set null;

alter table public.payout_adjustments
  drop constraint if exists payout_adjustments_target_recipient_type_check;
alter table public.payout_adjustments
  add constraint payout_adjustments_target_recipient_type_check
  check (target_recipient_type is null or target_recipient_type in ('player', 'referrer'));

alter table public.payout_adjustments
  drop constraint if exists payout_adjustments_reason_check;
alter table public.payout_adjustments
  add constraint payout_adjustments_reason_check
  check (
    reason in (
      'post_close_refund',
      'chargeback_dispute',
      'chargeback_won',
      'post_close_payment',
      'carryover_shortfall'
    )
  );

-- 5. Hardened 16-arg process_stripe_webhook_event()
drop function if exists public.process_stripe_webhook_event(
  text, text, bigint, uuid, text, text, text, text, integer, integer, boolean, text, text, text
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
  p_dispute_status text default null,
  p_dispute_id text default null,
  p_payment_intent_id text default null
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
  v_refund_delta integer := 0;
  v_restore_amount integer := 0;
  v_should_update_status boolean := false;
  v_matches_current_sub boolean := true;
  v_can_overwrite_sub boolean := false;
  v_is_month_closed boolean := false;
  v_adjustment_recorded boolean := false;
  v_has_newer_paid_month boolean := false;
  v_dispute_id text;
  v_dispute public.stripe_disputes%rowtype;
  v_normalized_dispute_status text;
  v_pi_id text := nullif(trim(p_payment_intent_id), '');
  v_charge_id text := nullif(trim(p_charge_id), '');
  v_invoice_id text := nullif(trim(p_invoice_id), '');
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

  if exists (select 1 from public.stripe_webhook_events where event_id = v_event_id) then
    return jsonb_build_object('status', 'duplicate', 'eventId', v_event_id);
  end if;

  -- Resolve user_id via customer_id -> charge_id -> invoice_id -> payment_intent_id
  if v_resolved_user_id is null and nullif(trim(p_customer_id), '') is not null then
    select id into v_resolved_user_id
    from public.profiles
    where stripe_customer_id = trim(p_customer_id)
    limit 1;
  end if;

  if v_resolved_user_id is null and v_charge_id is not null then
    select pt.user_id into v_resolved_user_id
    from public.payment_transactions pt
    where pt.provider_charge_id = v_charge_id
    order by pt.created_at desc
    limit 1;
  end if;

  if v_resolved_user_id is null and v_invoice_id is not null then
    select pt.user_id into v_resolved_user_id
    from public.payment_transactions pt
    where pt.provider_invoice_id = v_invoice_id
    order by pt.created_at desc
    limit 1;
  end if;

  if v_resolved_user_id is null and v_pi_id is not null then
    select pt.user_id into v_resolved_user_id
    from public.payment_transactions pt
    where pt.provider_payment_intent_id = v_pi_id
    order by pt.created_at desc
    limit 1;
  end if;

  if v_resolved_user_id is null then
    return jsonb_build_object(
      'status', 'unresolved_user',
      'retryable', true,
      'reason', 'unresolved-user',
      'eventType', v_event_type
    );
  end if;

  select * into v_profile
  from public.profiles
  where id = v_resolved_user_id
  for update;

  if not found then
    return jsonb_build_object(
      'status', 'unresolved_user',
      'retryable', true,
      'reason', 'profile-not-found',
      'eventType', v_event_type
    );
  end if;

  -- Record event idempotency ONLY after user & profile are confirmed
  insert into public.stripe_webhook_events (event_id, event_type)
  values (v_event_id, v_event_type)
  on conflict (event_id) do nothing
  returning event_id into v_inserted_event_id;

  if v_inserted_event_id is null then
    return jsonb_build_object('status', 'duplicate', 'eventId', v_event_id);
  end if;

  v_should_update_status := (
    v_event_ts = 0 or v_event_ts >= coalesce(v_profile.stripe_last_event_created, 0)
  );

  if v_event_type = 'checkout.session.completed' then
    -- Clear tracked open checkout session for this user once checkout completes
    delete from public.stripe_checkout_sessions where user_id = v_resolved_user_id;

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

    perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_target_month));

    insert into public.payment_transactions (
      user_id,
      provider,
      provider_event_id,
      provider_invoice_id,
      provider_charge_id,
      provider_payment_intent_id,
      amount_jpy,
      status,
      billing_month
    ) values (
      v_resolved_user_id,
      'stripe',
      v_event_id,
      v_invoice_id,
      v_charge_id,
      v_pi_id,
      greatest(0, p_amount_jpy),
      'paid',
      v_target_month
    )
    on conflict (provider_event_id) do nothing;

    -- 4-3: If the invoice's target billing month is already closed, record a credit
    -- payout_adjustment so the delayed payment is distributed in the next open month.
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
        'post_close_payment',
        greatest(0, p_amount_jpy),
        'pending'
      )
      on conflict (provider_event_id) do nothing;
      v_adjustment_recorded := true;
    end if;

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
      'billingMonth', v_target_month,
      'adjustmentRecorded', v_adjustment_recorded
    );
  end if;

  if v_event_type = 'invoice.payment_failed' then
    insert into public.payment_transactions (
      user_id,
      provider,
      provider_event_id,
      provider_invoice_id,
      provider_charge_id,
      provider_payment_intent_id,
      amount_jpy,
      status,
      billing_month
    ) values (
      v_resolved_user_id,
      'stripe',
      v_event_id,
      v_invoice_id,
      v_charge_id,
      v_pi_id,
      greatest(0, coalesce(p_amount_jpy, 0)),
      'failed',
      v_target_month
    )
    on conflict (provider_event_id) do nothing;

    return jsonb_build_object('status', 'ok', 'eventType', v_event_type);
  end if;

  -- Normal refunds (separated from chargebacks via refund_source = 'refund')
  if v_event_type = 'charge.refunded' then
    -- Resolve original paid billing_month: invoice_id -> charge_id -> payment_intent_id (Basil)
    if v_invoice_id is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_invoice_id = v_invoice_id
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;
    end if;

    if v_orig_month is null and v_charge_id is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_charge_id = v_charge_id
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;
    end if;

    if v_orig_month is null and v_pi_id is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_payment_intent_id = v_pi_id
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;
    end if;

    if v_orig_month is not null then
      v_target_month := v_orig_month;
    end if;

    perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_target_month));

    -- Sum only prior normal refunds (never mix chargeback rows)
    if v_charge_id is not null then
      select coalesce(sum(pt.amount_jpy), 0)::bigint into v_already_refunded
      from public.payment_transactions pt
      where pt.provider_charge_id = v_charge_id
        and pt.status = 'refunded'
        and coalesce(pt.refund_source, 'refund') = 'refund';
    elsif v_invoice_id is not null then
      select coalesce(sum(pt.amount_jpy), 0)::bigint into v_already_refunded
      from public.payment_transactions pt
      where pt.provider_invoice_id = v_invoice_id
        and pt.status = 'refunded'
        and coalesce(pt.refund_source, 'refund') = 'refund';
    elsif v_pi_id is not null then
      select coalesce(sum(pt.amount_jpy), 0)::bigint into v_already_refunded
      from public.payment_transactions pt
      where pt.provider_payment_intent_id = v_pi_id
        and pt.status = 'refunded'
        and coalesce(pt.refund_source, 'refund') = 'refund';
    end if;

    v_refund_delta := greatest(
      0,
      greatest(0, coalesce(p_cumulative_refunded_jpy, 0)) - v_already_refunded::integer
    );

    if v_refund_delta > 0 then
      insert into public.payment_transactions (
        user_id,
        provider,
        provider_event_id,
        provider_invoice_id,
        provider_charge_id,
        provider_payment_intent_id,
        amount_jpy,
        status,
        refund_source,
        billing_month
      ) values (
        v_resolved_user_id,
        'stripe',
        v_event_id,
        v_invoice_id,
        v_charge_id,
        v_pi_id,
        v_refund_delta,
        'refunded',
        'refund',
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
          'post_close_refund',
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

    -- N2: Never revoke active access when refunding an OLDER month if a newer month is already paid
    select exists (
      select 1
      from public.payment_transactions pt
      where pt.user_id = v_resolved_user_id
        and pt.status = 'paid'
        and pt.amount_jpy > 0
        and pt.billing_month > v_target_month
    ) into v_has_newer_paid_month;

    if coalesce(p_is_full_refund, false)
       and not v_has_newer_paid_month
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
      'adjustmentRecorded', v_adjustment_recorded,
      'keptActiveForNewerMonth', v_has_newer_paid_month
    );
  end if;

  -- Chargeback dispute created (state machine keyed by dispute_id)
  if v_event_type = 'charge.dispute.created' then
    if v_charge_id is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_charge_id = v_charge_id
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;
    end if;

    if v_orig_month is null and v_pi_id is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_payment_intent_id = v_pi_id
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;
    end if;

    if v_orig_month is not null then
      v_target_month := v_orig_month;
    end if;

    perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_target_month));

    v_dispute_id := coalesce(
      nullif(trim(p_dispute_id), ''),
      'charge:' || coalesce(v_charge_id, v_event_id)
    );
    v_refund_delta := greatest(0, coalesce(p_amount_jpy, 0));

    select * into v_dispute
    from public.stripe_disputes
    where dispute_id = v_dispute_id
    for update;

    if found then
      if v_dispute.status = 'won' then
        -- Out-of-order: dispute.closed (won) arrived BEFORE dispute.created.
        -- Never debit or double-count; just record created_event_id.
        update public.stripe_disputes
        set created_event_id = coalesce(created_event_id, v_event_id),
            updated_at = now()
        where dispute_id = v_dispute_id;

        return jsonb_build_object(
          'status', 'ok',
          'eventType', v_event_type,
          'disputeId', v_dispute_id,
          'userId', v_resolved_user_id,
          'refundDeltaJpy', 0,
          'billingMonth', v_dispute.billing_month,
          'adjustmentRecorded', false,
          'alreadyWon', true
        );
      end if;

      if v_dispute.debited_jpy > 0 then
        return jsonb_build_object(
          'status', 'ok',
          'eventType', v_event_type,
          'disputeId', v_dispute_id,
          'userId', v_resolved_user_id,
          'refundDeltaJpy', 0,
          'billingMonth', v_dispute.billing_month,
          'adjustmentRecorded', false
        );
      end if;

      update public.stripe_disputes
      set
        debited_jpy = v_refund_delta,
        amount_jpy = greatest(amount_jpy, v_refund_delta),
        created_event_id = coalesce(created_event_id, v_event_id),
        updated_at = now()
      where dispute_id = v_dispute_id;
    else
      insert into public.stripe_disputes (
        dispute_id,
        charge_id,
        payment_intent_id,
        user_id,
        billing_month,
        amount_jpy,
        status,
        debited_jpy,
        restored_jpy,
        created_event_id
      ) values (
        v_dispute_id,
        coalesce(v_charge_id, v_dispute_id),
        v_pi_id,
        v_resolved_user_id,
        v_target_month,
        v_refund_delta,
        'created',
        v_refund_delta,
        0,
        v_event_id
      );
    end if;

    if v_refund_delta > 0 then
      insert into public.payment_transactions (
        user_id,
        provider,
        provider_event_id,
        provider_invoice_id,
        provider_charge_id,
        provider_payment_intent_id,
        amount_jpy,
        status,
        refund_source,
        billing_month
      ) values (
        v_resolved_user_id,
        'stripe',
        v_event_id,
        v_invoice_id,
        v_charge_id,
        v_pi_id,
        v_refund_delta,
        'refunded',
        'chargeback',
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
          'chargeback_dispute',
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

    if v_profile.billing_source = 'stripe'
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
      'disputeId', v_dispute_id,
      'userId', v_resolved_user_id,
      'refundDeltaJpy', v_refund_delta,
      'billingMonth', v_target_month,
      'adjustmentRecorded', v_adjustment_recorded
    );
  end if;

  -- Chargeback dispute closed (only restores what was actually debited for THIS dispute_id)
  if v_event_type = 'charge.dispute.closed' then
    v_dispute_id := coalesce(
      nullif(trim(p_dispute_id), ''),
      'charge:' || coalesce(v_charge_id, v_event_id)
    );
    v_normalized_dispute_status := case
      when coalesce(nullif(trim(p_dispute_status), ''), '') = 'won' then 'won'
      when coalesce(nullif(trim(p_dispute_status), ''), '') = 'warning_closed' then 'warning_closed'
      else 'lost'
    end;

    if v_charge_id is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_charge_id = v_charge_id
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;
    end if;

    if v_orig_month is null and v_pi_id is not null then
      select pt.billing_month into v_orig_month
      from public.payment_transactions pt
      where pt.provider_payment_intent_id = v_pi_id
        and pt.status = 'paid'
      order by pt.created_at desc
      limit 1;
    end if;

    if v_orig_month is not null then
      v_target_month := v_orig_month;
    end if;

    perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_target_month));

    select * into v_dispute
    from public.stripe_disputes
    where dispute_id = v_dispute_id
    for update;

    if not found then
      -- Out-of-order: closed arrived before created. Record terminal state with debited=0,
      -- restored=0 so we NEVER inflate revenue and any late-arriving 'created' is ignored.
      insert into public.stripe_disputes (
        dispute_id,
        charge_id,
        payment_intent_id,
        user_id,
        billing_month,
        amount_jpy,
        status,
        debited_jpy,
        restored_jpy,
        closed_event_id
      ) values (
        v_dispute_id,
        coalesce(v_charge_id, v_dispute_id),
        v_pi_id,
        v_resolved_user_id,
        v_target_month,
        greatest(0, coalesce(p_amount_jpy, 0)),
        v_normalized_dispute_status,
        0,
        0,
        v_event_id
      );

      return jsonb_build_object(
        'status', 'ok',
        'eventType', v_event_type,
        'disputeId', v_dispute_id,
        'disputeStatus', v_normalized_dispute_status,
        'userId', v_resolved_user_id,
        'restoredAmountJpy', 0,
        'billingMonth', v_target_month,
        'adjustmentRecorded', false
      );
    end if;

    v_target_month := v_dispute.billing_month;

    if v_normalized_dispute_status <> 'won' then
      update public.stripe_disputes
      set
        status = v_normalized_dispute_status,
        closed_event_id = coalesce(closed_event_id, v_event_id),
        updated_at = now()
      where dispute_id = v_dispute_id;

      return jsonb_build_object(
        'status', 'ok',
        'eventType', v_event_type,
        'disputeId', v_dispute_id,
        'disputeStatus', v_normalized_dispute_status,
        'restoredAmountJpy', 0
      );
    end if;

    -- Strictly cap restoration to actually debited amount minus already restored amount
    v_restore_amount := greatest(
      0,
      least(
        greatest(0, coalesce(p_amount_jpy, v_dispute.debited_jpy)),
        v_dispute.debited_jpy - v_dispute.restored_jpy
      )
    );

    update public.stripe_disputes
    set
      status = 'won',
      restored_jpy = restored_jpy + v_restore_amount,
      closed_event_id = coalesce(closed_event_id, v_event_id),
      updated_at = now()
    where dispute_id = v_dispute_id;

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
          provider_payment_intent_id,
          amount_jpy,
          status,
          billing_month
        ) values (
          v_resolved_user_id,
          'stripe',
          v_event_id,
          v_invoice_id,
          v_charge_id,
          v_pi_id,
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
      'disputeId', v_dispute_id,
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

    -- Preserve distinct 'past_due' status so UI guides user to Stripe Billing Portal
    if v_event_type = 'customer.subscription.updated'
       and p_subscription_status in ('past_due', 'unpaid')
       and v_profile.billing_source = 'stripe'
       and v_matches_current_sub then
      update public.profiles
      set
        subscription_status = 'past_due',
        stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
      where id = v_resolved_user_id;
    elsif (v_event_type = 'customer.subscription.deleted'
        or p_subscription_status in ('canceled', 'incomplete_expired'))
       and v_profile.billing_source = 'stripe'
       and v_matches_current_sub then
      update public.profiles
      set
        subscription_status = 'canceled',
        stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
      where id = v_resolved_user_id;
    elsif p_subscription_status in ('trialing', 'incomplete') then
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
  text, text, bigint, uuid, text, text, text, text, integer, integer, boolean, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.process_stripe_webhook_event(
  text, text, bigint, uuid, text, text, text, text, integer, integer, boolean, text, text, text, text, text
) to service_role;

-- 6. Atomic monthly payout close RPC with transactional audit_log + shortfall carryover
drop function if exists public.close_monthly_payout_snapshot(
  text, integer, integer, integer, integer, integer, integer, integer, jsonb, uuid, uuid[]
);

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
  p_applied_adjustment_ids uuid[] default '{}'::uuid[],
  p_unrecovered_shortfalls jsonb default '[]'::jsonb,
  p_audit_after_data jsonb default null,
  p_audit_ip_hash text default null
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
  v_shortfall jsonb;
  v_recipient_id uuid;
  v_recipient_type text;
  v_shortfall_jpy integer;
  v_carryover_count integer := 0;
begin
  if v_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'invalid billing_month: %', v_month;
  end if;

  -- Serialize with process_stripe_webhook_event() on the exact same billing month
  perform pg_advisory_xact_lock(hashtext('aiueotv_billing_month:' || v_month));

  if exists (select 1 from public.monthly_payout_snapshots where billing_month = v_month) then
    return jsonb_build_object('status', 'already_closed', 'billingMonth', v_month);
  end if;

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

  -- 4-4: Carry forward any unrecovered shortfalls into next month's pending debit adjustments
  if p_unrecovered_shortfalls is not null and jsonb_typeof(p_unrecovered_shortfalls) = 'array' then
    for v_shortfall in select * from jsonb_array_elements(p_unrecovered_shortfalls)
    loop
      v_shortfall_jpy := greatest(0, coalesce((v_shortfall->>'shortfallJpy')::integer, 0));
      v_recipient_type := coalesce(v_shortfall->>'recipientType', '');
      if v_shortfall_jpy > 0
         and v_recipient_type in ('player', 'referrer')
         and nullif(v_shortfall->>'recipientId', '') is not null then
        v_recipient_id := (v_shortfall->>'recipientId')::uuid;
        insert into public.payout_adjustments (
          original_billing_month,
          adjustment_billing_month,
          user_id,
          target_recipient_id,
          target_recipient_type,
          source_snapshot_id,
          provider_event_id,
          direction,
          reason,
          amount_jpy,
          status
        ) values (
          v_month,
          v_month,
          v_recipient_id,
          v_recipient_id,
          v_recipient_type,
          v_snapshot.id,
          'carryover:' || v_month || ':' || v_recipient_type || ':' || v_recipient_id::text,
          'debit',
          'carryover_shortfall',
          v_shortfall_jpy,
          'pending'
        )
        on conflict (provider_event_id) do nothing;
        v_carryover_count := v_carryover_count + 1;
      end if;
    end loop;
  end if;

  -- 4-2: Record admin_audit_logs inside the EXACT same transaction.
  -- If audit logging fails, PostgreSQL rolls back snapshot + applied adjustments + carryovers cleanly.
  if p_closed_by is not null then
    insert into public.admin_audit_logs (
      actor_user_id,
      action,
      target_type,
      target_id,
      after_data,
      ip_hash
    ) values (
      p_closed_by,
      'payout.close_month',
      'monthly_payout_snapshot',
      v_snapshot.id::text,
      coalesce(
        p_audit_after_data,
        jsonb_build_object(
          'billing_month', v_month,
          'active_paid_members', v_snapshot.active_paid_members,
          'total_revenue_jpy', v_snapshot.total_revenue_jpy,
          'player_pool_jpy', v_snapshot.player_pool_jpy,
          'referrer_pool_jpy', v_snapshot.referrer_pool_jpy,
          'applied_adjustment_count', coalesce(array_length(p_applied_adjustment_ids, 1), 0),
          'carryover_shortfall_count', v_carryover_count
        )
      ),
      p_audit_ip_hash
    );
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'snapshot', to_jsonb(v_snapshot),
    'carryoverCount', v_carryover_count
  );
end;
$$;

revoke all on function public.close_monthly_payout_snapshot(
  text, integer, integer, integer, integer, integer, integer, integer, jsonb, uuid, uuid[], jsonb, jsonb, text
) from public, anon, authenticated;
grant execute on function public.close_monthly_payout_snapshot(
  text, integer, integer, integer, integer, integer, integer, integer, jsonb, uuid, uuid[], jsonb, jsonb, text
) to service_role;

commit;
