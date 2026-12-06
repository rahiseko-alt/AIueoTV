-- ============================================================================
-- AIUEO TV: P1 Operational Hardening Migration
-- 1. Track open Stripe Checkout Sessions per user (stripe_checkout_sessions)
--    to completely eliminate duplicate subscriptions across any time window.
-- 2. Add deterministic pagination (p_limit / p_offset) to SQL aggregation RPCs
--    (get_monthly_net_payments_by_user, get_monthly_viewer_player_watch_summary)
--    so >1,000 paying users or viewer-player pairs never silently truncate.
-- 3. Add row-locked RPC update_monthly_payout_snapshot_state() so concurrent
--    admin payout updates (mark_recipient_paid / clear_hold / mark_month_paid)
--    never suffer lost updates.
-- 4. Make consume_free_invite_token() atomically grant unlimited free access
--    on public.profiles inside the same transaction as token redemption.
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

-- 1. Per-user open Stripe Checkout Session tracking (prevents duplicate subscriptions)
create table if not exists public.stripe_checkout_sessions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  session_id text not null unique,
  checkout_url text not null,
  price_id text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.stripe_checkout_sessions enable row level security;
revoke all on table public.stripe_checkout_sessions from public, anon, authenticated;
grant select, insert, update, delete on table public.stripe_checkout_sessions to service_role;

-- 2. Paginated SQL aggregation RPCs (eliminates PostgREST 1,000-row cap on grouped results)
drop function if exists public.get_monthly_net_payments_by_user(text);

create or replace function public.get_monthly_net_payments_by_user(
  p_billing_month text,
  p_limit integer default 1000,
  p_offset integer default 0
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
  group by pt.user_id
  order by pt.user_id asc
  limit greatest(1, least(coalesce(p_limit, 1000), 5000))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.get_monthly_net_payments_by_user(text, integer, integer) from public, anon, authenticated;
grant execute on function public.get_monthly_net_payments_by_user(text, integer, integer) to service_role;

drop function if exists public.get_monthly_viewer_player_watch_summary(text);

create or replace function public.get_monthly_viewer_player_watch_summary(
  p_billing_month text,
  p_limit integer default 1000,
  p_offset integer default 0
)
returns table (
  viewer_id uuid,
  player_id uuid,
  valid_seconds bigint
)
language sql
security definer
set search_path = public
as $$
  select
    wl.viewer_id,
    wl.player_id,
    coalesce(sum(wl.watched_seconds), 0)::bigint as valid_seconds
  from public.watch_logs wl
  where wl.billing_month = p_billing_month
    and wl.is_counted_for_payout = true
  group by wl.viewer_id, wl.player_id
  order by wl.viewer_id asc, wl.player_id asc
  limit greatest(1, least(coalesce(p_limit, 1000), 5000))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.get_monthly_viewer_player_watch_summary(text, integer, integer) from public, anon, authenticated;
grant execute on function public.get_monthly_viewer_player_watch_summary(text, integer, integer) to service_role;

-- 3. Row-locked atomic monthly payout snapshot state updater (prevents concurrent admin lost updates)
create or replace function public.update_monthly_payout_snapshot_state(
  p_snapshot_id uuid,
  p_action text,
  p_recipient_id uuid default null,
  p_player_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snap public.monthly_payout_snapshots%rowtype;
  v_breakdown jsonb;
  v_paid_ids text[];
  v_cleared_ids text[];
  v_valid_player_ids text[];
  v_valid_recipient_ids text[];
  v_payable_recipient_ids text[];
  v_unresolved_hold_ids text[];
  v_unpaid_ids text[];
  v_target_text text;
begin
  if p_snapshot_id is null then
    return jsonb_build_object('status', 'invalid_input', 'message', 'snapshot_id is required');
  end if;

  -- Lock snapshot row exclusively to serialize concurrent admin PATCH actions
  select * into v_snap
  from public.monthly_payout_snapshots
  where id = p_snapshot_id
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  v_breakdown := coalesce(v_snap.breakdown, '{}'::jsonb);

  select coalesce(array_agg(distinct elem), '{}'::text[])
  into v_paid_ids
  from jsonb_array_elements_text(coalesce(v_breakdown->'paidRecipientIds', '[]'::jsonb)) as elem;

  select coalesce(array_agg(distinct elem), '{}'::text[])
  into v_cleared_ids
  from jsonb_array_elements_text(coalesce(v_breakdown->'clearedHoldPlayerIds', '[]'::jsonb)) as elem;

  select coalesce(array_agg(distinct r->>'id'), '{}'::text[])
  into v_valid_player_ids
  from jsonb_array_elements(coalesce(v_breakdown->'playerPayoutRows', '[]'::jsonb)) as r
  where r ? 'id' and nullif(r->>'id', '') is not null;

  select coalesce(array_agg(distinct uid), '{}'::text[])
  into v_valid_recipient_ids
  from (
    select unnest(v_valid_player_ids) as uid
    union
    select r->>'id' as uid
    from jsonb_array_elements(coalesce(v_breakdown->'referrerPayoutRows', '[]'::jsonb)) as r
    where r ? 'id' and nullif(r->>'id', '') is not null
  ) u;

  select coalesce(array_agg(distinct uid), '{}'::text[])
  into v_payable_recipient_ids
  from (
    select r->>'id' as uid
    from jsonb_array_elements(coalesce(v_breakdown->'playerPayoutRows', '[]'::jsonb)) as r
    where r ? 'id'
      and nullif(r->>'id', '') is not null
      and coalesce((r->>'totalPayout')::numeric, (r->>'watchPayout')::numeric, 0) > 0
    union
    select r->>'id' as uid
    from jsonb_array_elements(coalesce(v_breakdown->'referrerPayoutRows', '[]'::jsonb)) as r
    where r ? 'id'
      and nullif(r->>'id', '') is not null
      and coalesce((r->>'monthlyPayout')::numeric, 0) > 0
  ) p;

  select coalesce(array_agg(distinct r->>'id'), '{}'::text[])
  into v_unresolved_hold_ids
  from jsonb_array_elements(coalesce(v_breakdown->'playerPayoutRows', '[]'::jsonb)) as r
  where (r->>'payoutHold')::boolean is true
    and r ? 'id'
    and nullif(r->>'id', '') is not null
    and not ((r->>'id') = any(v_cleared_ids));

  if p_action = 'mark_recipient_paid' then
    if p_recipient_id is null then
      return jsonb_build_object('status', 'invalid_recipient');
    end if;
    v_target_text := p_recipient_id::text;
    if not (v_target_text = any(v_valid_recipient_ids)) then
      return jsonb_build_object('status', 'invalid_recipient');
    end if;
    if v_target_text = any(v_unresolved_hold_ids) then
      return jsonb_build_object('status', 'hold_unresolved');
    end if;
    if not (v_target_text = any(v_paid_ids)) then
      v_paid_ids := array_append(v_paid_ids, v_target_text);
    end if;
    v_breakdown := jsonb_set(v_breakdown, '{paidRecipientIds}', to_jsonb(v_paid_ids), true);

    update public.monthly_payout_snapshots
    set breakdown = v_breakdown
    where id = p_snapshot_id
    returning * into v_snap;

    return jsonb_build_object('status', 'ok', 'snapshot', to_jsonb(v_snap));
  end if;

  if p_action = 'clear_hold' then
    if p_player_id is null then
      return jsonb_build_object('status', 'invalid_player');
    end if;
    v_target_text := p_player_id::text;
    if not (v_target_text = any(v_valid_player_ids)) then
      return jsonb_build_object('status', 'invalid_player');
    end if;
    if not (v_target_text = any(v_cleared_ids)) then
      v_cleared_ids := array_append(v_cleared_ids, v_target_text);
    end if;
    v_breakdown := jsonb_set(v_breakdown, '{clearedHoldPlayerIds}', to_jsonb(v_cleared_ids), true);

    update public.monthly_payout_snapshots
    set breakdown = v_breakdown
    where id = p_snapshot_id
    returning * into v_snap;

    return jsonb_build_object('status', 'ok', 'snapshot', to_jsonb(v_snap));
  end if;

  if p_action = 'mark_month_paid' then
    if coalesce(array_length(v_unresolved_hold_ids, 1), 0) > 0 then
      return jsonb_build_object(
        'status', 'holds_remaining',
        'count', array_length(v_unresolved_hold_ids, 1)
      );
    end if;

    select coalesce(array_agg(uid), '{}'::text[])
    into v_unpaid_ids
    from unnest(v_payable_recipient_ids) as uid
    where not (uid = any(v_paid_ids));

    if coalesce(array_length(v_unpaid_ids, 1), 0) > 0 then
      return jsonb_build_object(
        'status', 'unpaid_remaining',
        'count', array_length(v_unpaid_ids, 1)
      );
    end if;

    update public.monthly_payout_snapshots
    set
      status = 'paid',
      paid_at = now()
    where id = p_snapshot_id
    returning * into v_snap;

    return jsonb_build_object('status', 'ok', 'snapshot', to_jsonb(v_snap));
  end if;

  return jsonb_build_object('status', 'invalid_action');
end;
$$;

revoke all on function public.update_monthly_payout_snapshot_state(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.update_monthly_payout_snapshot_state(uuid, text, uuid, uuid) to service_role;

-- 4. Atomic free invite token redemption + privilege grant in a single transaction
create or replace function public.consume_free_invite_token(
  p_token_hash text,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_tok public.free_invite_tokens%rowtype;
  v_profile public.profiles%rowtype;
begin
  if p_token_hash is null or length(p_token_hash) <> 64 or p_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_input');
  end if;

  -- Lock target profile row first so privilege grant cannot fail after token consumption
  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'profile_not_found');
  end if;

  if exists (select 1 from public.free_invite_redemptions where user_id = p_user_id) then
    return jsonb_build_object('ok', false, 'reason', 'already_redeemed');
  end if;

  select * into v_tok
  from public.free_invite_tokens
  where token_hash = p_token_hash
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_tok.revoked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'revoked');
  end if;

  if v_tok.expires_at <= v_now then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  if v_tok.used_count >= v_tok.max_uses then
    return jsonb_build_object('ok', false, 'reason', 'exhausted');
  end if;

  insert into public.free_invite_redemptions (token_id, user_id, redeemed_at)
  values (v_tok.id, p_user_id, v_now);

  update public.free_invite_tokens
  set used_count = used_count + 1
  where id = v_tok.id;

  -- Atomically grant unlimited free access inside the same transaction
  update public.profiles
  set
    free_access_type = 'unlimited',
    free_access_expires_at = null,
    count_free_watch_for_payout = false,
    referred_by_user_id = case
      when referred_by_user_id is null and v_tok.created_by_user_id is not null and v_tok.created_by_user_id <> p_user_id
        then v_tok.created_by_user_id
      else referred_by_user_id
    end,
    updated_at = v_now
  where id = p_user_id;

  return jsonb_build_object(
    'ok', true,
    'tokenId', v_tok.id,
    'createdByUserId', v_tok.created_by_user_id,
    'privilegeGranted', true
  );
end;
$$;

revoke all on function public.consume_free_invite_token(text, uuid) from public, anon, authenticated;
grant execute on function public.consume_free_invite_token(text, uuid) to service_role;

commit;
