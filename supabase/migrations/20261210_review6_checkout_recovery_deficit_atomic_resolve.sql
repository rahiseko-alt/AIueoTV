-- ============================================================================
-- AIUEO TV: Review #6 Final Hardening Migration
-- 1. 4-1 (High): Preserve idempotency_key on expired pending checkout slot
--    within Stripe's 24h idempotency window (23h safety window) so network
--    timeouts/unknown outcomes safely recover the exact Stripe session without
--    creating duplicates.
-- 2. 4-2 (High): Allow negative operator_pool_jpy in close_monthly_payout_snapshot()
--    so operator deficits from post-close refunds are persisted accurately rather
--    than clamped to 0.
-- 3. 4-3 (Medium): Add atomic row-locked RPC resolve_payout_adjustment_atomic()
--    combining status transition + admin_audit_logs INSERT inside a single transaction.
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

-- 1. 4-1: Idempotency-preserving checkout slot reservation for crash/timeout recovery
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
  v_price text := coalesce(nullif(trim(p_price_id), ''), 'unknown');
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

    -- 4-1: If a prior pending attempt timed out / suffered a network error within
    -- Stripe's 24h idempotency window (23h margin) for the SAME price_id, REUSE the
    -- exact same idempotency_key & reservationId so Stripe returns the original session
    -- if it was already created rather than creating a second checkout session.
    if v_existing.status = 'pending'
       and v_existing.idempotency_key is not null
       and v_existing.price_id = v_price
       and v_existing.created_at > (now() - interval '23 hours') then
      update public.stripe_checkout_sessions
      set
        locked_until = v_lock_until,
        expires_at = v_lock_until
      where user_id = p_user_id;

      return jsonb_build_object(
        'status', 'reserved',
        'recovered', true,
        'reservationId', v_existing.session_id,
        'idempotencyKey', v_existing.idempotency_key,
        'lockedUntil', v_lock_until
      );
    end if;

    -- Stale (>23h) or different price pending reservation: clear and start fresh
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
    v_price,
    v_lock_until,
    'pending',
    v_idem_key,
    v_lock_until
  );

  return jsonb_build_object(
    'status', 'reserved',
    'recovered', false,
    'reservationId', v_reservation_id,
    'idempotencyKey', v_idem_key,
    'lockedUntil', v_lock_until
  );
end;
$$;

revoke all on function public.reserve_stripe_checkout_slot(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_stripe_checkout_slot(uuid, text, integer) to service_role;

-- 2. 4-2: Persist exact signed operator_pool_jpy (allow negative deficit) in monthly close RPC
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
    coalesce(p_operator_pool_jpy, 0),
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
          'operator_pool_jpy', v_snapshot.operator_pool_jpy,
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

-- 3. 4-3: Row-locked atomic payout_adjustment resolution + transactional audit_log
create or replace function public.resolve_payout_adjustment_atomic(
  p_adjustment_id uuid,
  p_resolution text,
  p_resolution_note text,
  p_actor_user_id uuid,
  p_ip_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_adj public.payout_adjustments%rowtype;
  v_updated public.payout_adjustments%rowtype;
  v_res text := trim(coalesce(p_resolution, ''));
begin
  if p_adjustment_id is null or p_actor_user_id is null then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  if v_res not in ('recovered_externally', 'operator_absorbed') then
    return jsonb_build_object('status', 'invalid_resolution');
  end if;

  select * into v_adj
  from public.payout_adjustments
  where id = p_adjustment_id
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_adj.status in ('recovered_externally', 'operator_absorbed') then
    return jsonb_build_object('status', 'already_resolved', 'currentStatus', v_adj.status);
  end if;

  update public.payout_adjustments
  set
    status = v_res,
    resolution_note = nullif(left(trim(coalesce(p_resolution_note, '')), 500), ''),
    resolved_by = p_actor_user_id,
    resolved_at = now()
  where id = p_adjustment_id
  returning * into v_updated;

  insert into public.admin_audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    before_data,
    after_data,
    ip_hash
  ) values (
    p_actor_user_id,
    'payout.resolve_adjustment',
    'payout_adjustment',
    v_updated.id::text,
    jsonb_build_object('status', v_adj.status),
    jsonb_build_object(
      'original_billing_month', v_updated.original_billing_month,
      'amount_jpy', v_updated.amount_jpy,
      'resolution', v_res,
      'resolution_note', v_updated.resolution_note
    ),
    p_ip_hash
  );

  return jsonb_build_object('status', 'ok', 'adjustment', to_jsonb(v_updated));
end;
$$;

revoke all on function public.resolve_payout_adjustment_atomic(uuid, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.resolve_payout_adjustment_atomic(uuid, text, text, uuid, text) to service_role;

commit;
