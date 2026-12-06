-- ============================================================================
-- AIUEO TV: P1 Billing & Payout Operational Controls Migration
-- 1. Create payout_adjustments table to record post-close refunds and chargebacks
-- 2. Extend process_stripe_webhook_event() to:
--    - Fail-closed on past_due subscriptions (revoke paid access immediately;
--      Stripe retries auto-restore on invoice.paid / active)
--    - Record post-close refund adjustments automatically when a refund hits
--      an already-closed billing_month
--    - Handle charge.dispute.created (chargebacks): record refund/adjustment
--      and revoke active Stripe subscription
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

-- 1. Post-close refund & chargeback adjustment ledger
create table if not exists public.payout_adjustments (
  id uuid primary key default gen_random_uuid(),
  original_billing_month text not null,
  adjustment_billing_month text not null,
  user_id uuid not null references public.profiles(id) on delete restrict,
  provider_event_id text not null unique,
  reason text not null check (reason in ('post_close_refund', 'chargeback_dispute')),
  amount_jpy integer not null check (amount_jpy > 0),
  status text not null default 'pending' check (status in ('pending', 'applied')),
  created_at timestamptz not null default now()
);

create index if not exists idx_payout_adjustments_orig_month
  on public.payout_adjustments (original_billing_month);

create index if not exists idx_payout_adjustments_adj_month
  on public.payout_adjustments (adjustment_billing_month, status);

alter table public.payout_adjustments enable row level security;
revoke all on table public.payout_adjustments from public, anon, authenticated;
grant select, insert, update, delete on table public.payout_adjustments to service_role;

-- 2. Extended atomic Stripe webhook processor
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
  p_billing_month text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted_event_id text;
  v_profile public.profiles%rowtype;
  v_event_ts bigint := greatest(0, coalesce(p_event_created, 0));
  v_current_month_jst text := to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM');
  v_target_month text := coalesce(nullif(trim(p_billing_month), ''), v_current_month_jst);
  v_orig_month text;
  v_already_refunded bigint := 0;
  v_refund_delta integer := 0;
  v_should_update_status boolean := false;
  v_matches_current_sub boolean := true;
  v_is_month_closed boolean := false;
  v_adjustment_recorded boolean := false;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0 then
    raise exception 'invalid event_id';
  end if;

  insert into public.stripe_webhook_events (event_id, event_type, event_created)
  values (trim(p_event_id), coalesce(nullif(trim(p_event_type), ''), 'unknown'), v_event_ts)
  on conflict (event_id) do nothing
  returning event_id into v_inserted_event_id;

  if v_inserted_event_id is null then
    return jsonb_build_object('status', 'duplicate', 'eventId', trim(p_event_id));
  end if;

  if exists (
    select 1 from public.payment_transactions where provider_event_id = trim(p_event_id)
  ) then
    return jsonb_build_object('status', 'duplicate', 'eventId', trim(p_event_id));
  end if;

  if p_user_id is null then
    return jsonb_build_object('status', 'ignored_no_user', 'eventType', p_event_type);
  end if;

  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('status', 'user_not_found', 'eventType', p_event_type);
  end if;

  v_should_update_status := (v_event_ts = 0 or v_event_ts >= coalesce(v_profile.stripe_last_event_created, 0));

  if p_event_type = 'checkout.session.completed' then
    update public.profiles
    set
      stripe_customer_id = coalesce(nullif(trim(p_customer_id), ''), stripe_customer_id),
      stripe_subscription_id = coalesce(nullif(trim(p_subscription_id), ''), stripe_subscription_id),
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
    where id = p_user_id;

    return jsonb_build_object('status', 'ok', 'eventType', p_event_type);
  end if;

  if p_event_type = 'invoice.paid' then
    if coalesce(p_amount_jpy, 0) <= 0 then
      return jsonb_build_object('status', 'ignored', 'reason', 'zero-amount-invoice');
    end if;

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
      p_user_id,
      'stripe',
      trim(p_event_id),
      nullif(trim(p_invoice_id), ''),
      nullif(trim(p_charge_id), ''),
      greatest(0, p_amount_jpy),
      'paid',
      v_target_month
    )
    on conflict (provider_event_id) do nothing;

    update public.profiles
    set
      stripe_customer_id = coalesce(nullif(trim(p_customer_id), ''), stripe_customer_id),
      stripe_subscription_id = coalesce(nullif(trim(p_subscription_id), ''), stripe_subscription_id),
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
    where id = p_user_id;

    return jsonb_build_object(
      'status', 'ok',
      'eventType', p_event_type,
      'amountJpy', greatest(0, p_amount_jpy),
      'billingMonth', v_target_month
    );
  end if;

  if p_event_type = 'invoice.payment_failed' then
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
      p_user_id,
      'stripe',
      trim(p_event_id),
      nullif(trim(p_invoice_id), ''),
      nullif(trim(p_charge_id), ''),
      greatest(0, coalesce(p_amount_jpy, 0)),
      'failed',
      v_target_month
    )
    on conflict (provider_event_id) do nothing;

    return jsonb_build_object('status', 'ok', 'eventType', p_event_type);
  end if;

  if p_event_type in ('charge.refunded', 'charge.dispute.created') then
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

    if p_event_type = 'charge.dispute.created' then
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
        p_user_id,
        'stripe',
        trim(p_event_id),
        nullif(trim(p_invoice_id), ''),
        nullif(trim(p_charge_id), ''),
        v_refund_delta,
        'refunded',
        v_target_month
      )
      on conflict (provider_event_id) do nothing;

      -- If the attributed billing_month is already closed, record a payout adjustment
      select exists (
        select 1 from public.monthly_payout_snapshots where billing_month = v_target_month
      ) into v_is_month_closed;

      if v_is_month_closed then
        insert into public.payout_adjustments (
          original_billing_month,
          adjustment_billing_month,
          user_id,
          provider_event_id,
          reason,
          amount_jpy,
          status
        ) values (
          v_target_month,
          v_current_month_jst,
          p_user_id,
          trim(p_event_id),
          case when p_event_type = 'charge.dispute.created' then 'chargeback_dispute' else 'post_close_refund' end,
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

    if (p_event_type = 'charge.dispute.created' or coalesce(p_is_full_refund, false))
       and v_profile.billing_source = 'stripe'
       and v_matches_current_sub
       and v_should_update_status then
      update public.profiles
      set
        subscription_status = 'canceled',
        stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
      where id = p_user_id;
    end if;

    return jsonb_build_object(
      'status', 'ok',
      'eventType', p_event_type,
      'refundDeltaJpy', v_refund_delta,
      'billingMonth', v_target_month,
      'adjustmentRecorded', v_adjustment_recorded
    );
  end if;

  if p_event_type in ('customer.subscription.deleted', 'customer.subscription.updated') then
    if not v_should_update_status then
      return jsonb_build_object('status', 'ignored_stale_event', 'eventType', p_event_type);
    end if;

    v_matches_current_sub := (
      nullif(trim(p_subscription_id), '') is null
      or v_profile.stripe_subscription_id is null
      or v_profile.stripe_subscription_id = trim(p_subscription_id)
    );

    -- Explicit fail-closed policy for past_due:
    -- Revoke paid watch access immediately when payment is past_due/unpaid/canceled/incomplete_expired.
    -- Automatic Stripe retries restore access immediately upon invoice.paid / active.
    if (p_event_type = 'customer.subscription.deleted'
        or p_subscription_status in ('past_due', 'canceled', 'unpaid', 'incomplete_expired'))
       and v_profile.billing_source = 'stripe'
       and v_matches_current_sub then
      update public.profiles
      set
        subscription_status = 'canceled',
        stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
      where id = p_user_id;
    elsif p_subscription_status = 'active' then
      update public.profiles
      set
        subscription_status = 'active',
        billing_source = 'stripe',
        stripe_subscription_id = coalesce(nullif(trim(p_subscription_id), ''), stripe_subscription_id),
        stripe_last_event_created = greatest(coalesce(stripe_last_event_created, 0), v_event_ts)
      where id = p_user_id;
    end if;

    return jsonb_build_object('status', 'ok', 'eventType', p_event_type);
  end if;

  return jsonb_build_object('status', 'ignored', 'eventType', p_event_type);
end;
$$;

revoke all on function public.process_stripe_webhook_event(text, text, bigint, uuid, text, text, text, text, integer, integer, boolean, text, text) from public, anon, authenticated;
grant execute on function public.process_stripe_webhook_event(text, text, bigint, uuid, text, text, text, text, integer, integer, boolean, text, text) to service_role;

commit;
