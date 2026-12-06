-- ============================================================================
-- AIUEO TV: P0 Billing & Accounting Integrity Migration
-- 1. Add provider_charge_id to payment_transactions for partial refund delta tracking
-- 2. Add stripe_last_event_created to profiles for out-of-order webhook protection
-- 3. Add single-transaction RPC process_stripe_webhook_event() so idempotency,
--    payment recording, partial refund delta calculation, and profile updates
--    commit or roll back atomically (failed deliveries can be safely retried)
-- 4. Add SQL aggregation RPC get_monthly_net_payments_by_user() to eliminate
--    PostgREST 1,000-row silent truncation on payment_transactions
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

-- 1. Track Stripe charge IDs on payment_transactions for exact partial refund deltas
alter table public.payment_transactions
  add column if not exists provider_charge_id text;

create index if not exists idx_payment_transactions_charge_id
  on public.payment_transactions (provider_charge_id)
  where provider_charge_id is not null;

create index if not exists idx_payment_transactions_month_status
  on public.payment_transactions (billing_month, status);

-- 2. Track latest processed Stripe event timestamp per profile to prevent out-of-order rollback
alter table public.profiles
  add column if not exists stripe_last_event_created bigint not null default 0;

-- 3. Atomic single-transaction Stripe webhook processor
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
  v_target_month text := coalesce(nullif(trim(p_billing_month), ''), to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM'));
  v_orig_month text;
  v_already_refunded bigint := 0;
  v_refund_delta integer := 0;
  v_should_update_status boolean := false;
  v_matches_current_sub boolean := true;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0 then
    raise exception 'invalid event_id';
  end if;

  -- Atomic idempotency claim inside the same transaction.
  -- If any subsequent statement fails, PostgreSQL rolls back this insert so Stripe retries succeed.
  insert into public.stripe_webhook_events (event_id, event_type, event_created)
  values (trim(p_event_id), coalesce(nullif(trim(p_event_type), ''), 'unknown'), v_event_ts)
  on conflict (event_id) do nothing
  returning event_id into v_inserted_event_id;

  if v_inserted_event_id is null then
    return jsonb_build_object('status', 'duplicate', 'eventId', trim(p_event_id));
  end if;

  -- Also guard against legacy payment_transactions recorded before stripe_webhook_events existed
  if exists (
    select 1 from public.payment_transactions where provider_event_id = trim(p_event_id)
  ) then
    return jsonb_build_object('status', 'duplicate', 'eventId', trim(p_event_id));
  end if;

  if p_user_id is null then
    return jsonb_build_object('status', 'ignored_no_user', 'eventType', p_event_type);
  end if;

  -- Lock profile row to serialize concurrent Stripe webhook deliveries for the same user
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

  if p_event_type = 'charge.refunded' then
    -- Attribute refund to the original invoice's billing_month when available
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
    end if;

    -- Compute incremental refund delta against previously recorded refunds for this charge/invoice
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
    end if;

    -- Full refund revokes active paid subscription only if it belongs to current subscription (or no sub id on profile)
    v_matches_current_sub := (
      nullif(trim(p_subscription_id), '') is null
      or v_profile.stripe_subscription_id is null
      or v_profile.stripe_subscription_id = trim(p_subscription_id)
    );

    if coalesce(p_is_full_refund, false)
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
      'billingMonth', v_target_month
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

    if (p_event_type = 'customer.subscription.deleted'
        or p_subscription_status in ('canceled', 'unpaid', 'incomplete_expired'))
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

-- 4. Full-table DB-side monthly net payment aggregation per user (eliminates 1,000-row cap)
create or replace function public.get_monthly_net_payments_by_user(
  p_billing_month text
)
returns table (
  user_id uuid,
  paid_jpy bigint,
  refunded_jpy bigint,
  net_jpy bigint,
  paid_tx_count bigint
)
language sql
security definer
set search_path = public
as $$
  select
    pt.user_id,
    coalesce(sum(pt.amount_jpy) filter (where pt.status = 'paid'), 0)::bigint as paid_jpy,
    coalesce(sum(pt.amount_jpy) filter (where pt.status = 'refunded'), 0)::bigint as refunded_jpy,
    greatest(
      0,
      coalesce(sum(pt.amount_jpy) filter (where pt.status = 'paid'), 0)
      - coalesce(sum(pt.amount_jpy) filter (where pt.status = 'refunded'), 0)
    )::bigint as net_jpy,
    count(*) filter (where pt.status = 'paid' and pt.amount_jpy > 0)::bigint as paid_tx_count
  from public.payment_transactions pt
  where pt.billing_month = p_billing_month
    and pt.status in ('paid', 'refunded')
  group by pt.user_id;
$$;

revoke all on function public.get_monthly_net_payments_by_user(text) from public, anon, authenticated;
grant execute on function public.get_monthly_net_payments_by_user(text) to service_role;

commit;
