-- Review 7 Hardening Migration (3-2, 3-4, 3-5)
-- 1. 3-2: Enforce 1-use & 24-hour max expiry on existing free_invite_tokens and inside consume_free_invite_token()
-- 2. 3-4: Prevent resolve_payout_adjustment_atomic() from mutating already-applied (offset) adjustment records
-- 3. 3-5: Atomically insert admin_audit_logs inside update_monthly_payout_snapshot_state() in a single transaction

begin;

-- ============================================================================
-- 1. 3-2: Retroactively enforce single-use & 24-hour rule on free_invite_tokens
-- ============================================================================
update public.free_invite_tokens
set
  max_uses = 1,
  expires_at = least(expires_at, created_at + interval '24 hours'),
  revoked_at = case
    when revoked_at is null
      and (used_count >= 1 or least(expires_at, created_at + interval '24 hours') <= now())
      then now()
    else revoked_at
  end
where max_uses <> 1
   or expires_at > created_at + interval '24 hours';

alter table public.free_invite_tokens
  drop constraint if exists free_invite_tokens_max_uses_check;

alter table public.free_invite_tokens
  add constraint free_invite_tokens_max_uses_check
  check (max_uses = 1);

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
  v_effective_expires_at timestamptz;
  v_effective_max_uses integer;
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

  -- Enforce 24-hour maximum lifetime and single-use cap even for legacy rows
  v_effective_expires_at := least(v_tok.expires_at, v_tok.created_at + interval '24 hours');
  v_effective_max_uses := least(v_tok.max_uses, 1);

  if v_effective_expires_at <= v_now then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  if v_tok.used_count >= v_effective_max_uses then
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

-- ============================================================================
-- 2. 3-4: Disallow resolving already-applied (offset) payout_adjustments
-- ============================================================================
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

  -- Protect accounting integrity: adjustments already offset against payouts cannot be re-resolved
  if v_adj.status = 'applied' then
    return jsonb_build_object('status', 'already_applied', 'currentStatus', v_adj.status);
  end if;

  if v_adj.status in ('recovered_externally', 'operator_absorbed') then
    return jsonb_build_object('status', 'already_resolved', 'currentStatus', v_adj.status);
  end if;

  if v_adj.status <> 'pending' then
    return jsonb_build_object('status', 'invalid_status', 'currentStatus', v_adj.status);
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

-- ============================================================================
-- 3. 3-5: Atomic state update + transactional admin_audit_logs in payout management
-- ============================================================================
drop function if exists public.update_monthly_payout_snapshot_state(uuid, text, uuid, uuid);

create or replace function public.update_monthly_payout_snapshot_state(
  p_snapshot_id uuid,
  p_action text,
  p_recipient_id uuid default null,
  p_player_id uuid default null,
  p_actor_user_id uuid default null,
  p_ip_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snap public.monthly_payout_snapshots%rowtype;
  v_before_status text;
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
  if p_snapshot_id is null or p_actor_user_id is null then
    return jsonb_build_object('status', 'invalid_input', 'message', 'snapshot_id and actor_user_id are required');
  end if;

  -- Lock snapshot row exclusively to serialize concurrent admin PATCH actions
  select * into v_snap
  from public.monthly_payout_snapshots
  where id = p_snapshot_id
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  v_before_status := v_snap.status;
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
      'payout.mark_recipient_paid',
      'monthly_payout_snapshot',
      v_snap.id::text,
      jsonb_build_object('status', v_before_status),
      jsonb_build_object(
        'billing_month', v_snap.billing_month,
        'action', p_action,
        'recipientId', p_recipient_id::text,
        'playerId', null
      ),
      p_ip_hash
    );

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
      'payout.clear_hold',
      'monthly_payout_snapshot',
      v_snap.id::text,
      jsonb_build_object('status', v_before_status),
      jsonb_build_object(
        'billing_month', v_snap.billing_month,
        'action', p_action,
        'recipientId', null,
        'playerId', p_player_id::text
      ),
      p_ip_hash
    );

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
      'payout.mark_month_paid',
      'monthly_payout_snapshot',
      v_snap.id::text,
      jsonb_build_object('status', v_before_status),
      jsonb_build_object(
        'billing_month', v_snap.billing_month,
        'action', p_action,
        'recipientId', null,
        'playerId', null
      ),
      p_ip_hash
    );

    return jsonb_build_object('status', 'ok', 'snapshot', to_jsonb(v_snap));
  end if;

  return jsonb_build_object('status', 'invalid_action');
end;
$$;

revoke all on function public.update_monthly_payout_snapshot_state(uuid, text, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.update_monthly_payout_snapshot_state(uuid, text, uuid, uuid, uuid, text) to service_role;

commit;
