-- ============================================================================
-- AIUEO TV: P0 Security Hardening Migration
-- 1. Distributed rate limit table & atomic RPC (api_rate_limits)
-- 2. Dedicated free-invite tokens with expiry, max_uses, revocation & atomic consumption
-- 3. Bunny video upload ownership tracking (bunny_video_uploads)
-- 4. Legacy unverified watch_logs quarantine (verified_by_rpc)
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

-- 1. Distributed Rate Limits (shared across serverless instances)
create table if not exists public.api_rate_limits (
  bucket_key text primary key,
  hit_count integer not null default 0,
  window_started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.api_rate_limits enable row level security;
revoke all on table public.api_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.api_rate_limits to service_role;

create or replace function public.check_distributed_rate_limit(
  p_key text,
  p_limit integer,
  p_window_sec integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_window interval := make_interval(secs => greatest(1, p_window_sec));
  v_row public.api_rate_limits%rowtype;
  v_retry_after integer;
begin
  if p_key is null or length(trim(p_key)) = 0 or p_limit < 1 then
    return jsonb_build_object('allowed', false, 'retryAfterSec', 60, 'remaining', 0);
  end if;

  -- Upsert atomically; reset window if expired, otherwise increment if under limit
  insert into public.api_rate_limits (bucket_key, hit_count, window_started_at, updated_at)
  values (p_key, 1, v_now, v_now)
  on conflict (bucket_key) do update
    set
      hit_count = case
        when public.api_rate_limits.window_started_at + v_window <= v_now then 1
        when public.api_rate_limits.hit_count >= p_limit then public.api_rate_limits.hit_count + 1
        else public.api_rate_limits.hit_count + 1
      end,
      window_started_at = case
        when public.api_rate_limits.window_started_at + v_window <= v_now then v_now
        else public.api_rate_limits.window_started_at
      end,
      updated_at = v_now
  returning * into v_row;

  if v_row.hit_count > p_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_row.window_started_at + v_window) - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'retryAfterSec', v_retry_after,
      'remaining', 0
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'retryAfterSec', 0,
    'remaining', greatest(0, p_limit - v_row.hit_count)
  );
end;
$$;

revoke all on function public.check_distributed_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_distributed_rate_limit(text, integer, integer) to service_role;

-- 2. Dedicated Free Invite Tokens (separate from normal referral codes)
create table if not exists public.free_invite_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  token_prefix text not null,
  created_by_user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default '',
  max_uses integer not null default 1 check (max_uses >= 1 and max_uses <= 1000),
  used_count integer not null default 0 check (used_count >= 0),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_free_invite_tokens_created_at
  on public.free_invite_tokens (created_at desc);

alter table public.free_invite_tokens enable row level security;
revoke all on table public.free_invite_tokens from public, anon, authenticated;
grant select, insert, update, delete on table public.free_invite_tokens to service_role;

create table if not exists public.free_invite_redemptions (
  id uuid primary key default gen_random_uuid(),
  token_id uuid not null references public.free_invite_tokens(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  redeemed_at timestamptz not null default now()
);

alter table public.free_invite_redemptions enable row level security;
revoke all on table public.free_invite_redemptions from public, anon, authenticated;
grant select, insert, update, delete on table public.free_invite_redemptions to service_role;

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
begin
  if p_token_hash is null or length(p_token_hash) <> 64 or p_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_input');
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

  update public.free_invite_tokens
  set used_count = used_count + 1
  where id = v_tok.id;

  insert into public.free_invite_redemptions (token_id, user_id, redeemed_at)
  values (v_tok.id, p_user_id, v_now);

  return jsonb_build_object(
    'ok', true,
    'tokenId', v_tok.id,
    'createdByUserId', v_tok.created_by_user_id
  );
end;
$$;

revoke all on function public.consume_free_invite_token(text, uuid) from public, anon, authenticated;
grant execute on function public.consume_free_invite_token(text, uuid) to service_role;

-- 3. Bunny Stream Video Upload Ownership Tracking
create table if not exists public.bunny_video_uploads (
  video_id text primary key,
  library_id text not null,
  uploader_user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_bunny_video_uploads_uploader
  on public.bunny_video_uploads (uploader_user_id, created_at desc);

alter table public.bunny_video_uploads enable row level security;
revoke all on table public.bunny_video_uploads from public, anon, authenticated;
grant select, insert, update, delete on table public.bunny_video_uploads to service_role;

-- 4. Quarantine Legacy Unverified Watch Logs & mark RPC-verified rows
alter table public.watch_logs
  add column if not exists verified_by_rpc boolean not null default false;

-- Any watch_log inserted prior to this hardening (not verified by atomic RPC) is
-- excluded from payout calculation so pre-fix spoofed records cannot inflate payouts.
update public.watch_logs
set is_counted_for_payout = false
where verified_by_rpc = false
  and is_counted_for_payout = true;

-- Update record_verified_watch_heartbeat to set verified_by_rpc = true
create or replace function public.record_verified_watch_heartbeat(
  p_viewer_id uuid,
  p_program_id uuid,
  p_session_id text,
  p_device_id text,
  p_token_jti text,
  p_token_iat bigint,
  p_seq integer,
  p_raw_played integer,
  p_watch_type text,
  p_access_counted boolean,
  p_billing_month text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_prog record;
  v_ws public.watch_sessions%rowtype;
  v_ws_found boolean := false;
  v_last_recorded_at timestamptz;
  v_elapsed_since_start double precision;
  v_elapsed_since_last double precision;
  v_effective_elapsed double precision;
  v_max_elapsed integer;
  v_claimed integer;
  v_credited integer;
  v_prog_24h_sec bigint := 0;
  v_valid_24h_sec bigint := 0;
  v_watch_type text;
  v_is_counted boolean;
  v_program_cap_sec bigint;
  v_daily_valid_cap_sec constant bigint := 28800;
begin
  perform 1 from public.profiles where id = p_viewer_id for update;
  if not found then
    return jsonb_build_object('status', 'profile_not_found');
  end if;

  select id, player_id, duration_seconds, is_published, deleted_at
    into v_prog
  from public.programs
  where id = p_program_id;

  if not found or v_prog.is_published is distinct from true or v_prog.deleted_at is not null then
    return jsonb_build_object('status', 'program_not_found');
  end if;

  v_elapsed_since_start := extract(epoch from v_now) - p_token_iat;
  if v_elapsed_since_start < 15 then
    return jsonb_build_object(
      'status', 'watch_too_short',
      'retryAfterSec', greatest(1, ceil(15 - v_elapsed_since_start)::integer)
    );
  end if;

  select * into v_ws
  from public.watch_sessions
  where token_jti = p_token_jti
  for update;

  if found then
    v_ws_found := true;
    if v_ws.user_id <> p_viewer_id or v_ws.program_id <> p_program_id then
      return jsonb_build_object('status', 'binding_mismatch');
    end if;
    if p_seq <= coalesce(v_ws.last_seq, 0) then
      return jsonb_build_object('status', 'replay_seq', 'lastSeq', coalesce(v_ws.last_seq, 0));
    end if;
  end if;

  select wl.recorded_at into v_last_recorded_at
  from public.watch_logs wl
  where wl.viewer_id = p_viewer_id
  order by wl.recorded_at desc
  limit 1;

  if v_last_recorded_at is not null then
    v_elapsed_since_last := extract(epoch from (v_now - v_last_recorded_at));
    if v_elapsed_since_last < 25 then
      return jsonb_build_object(
        'status', 'heartbeat_too_frequent',
        'retryAfterSec', greatest(1, ceil(25 - v_elapsed_since_last)::integer)
      );
    end if;
  end if;

  v_effective_elapsed := least(coalesce(v_elapsed_since_last, v_elapsed_since_start), v_elapsed_since_start);
  v_max_elapsed := least(65, greatest(0, floor(v_effective_elapsed)::integer + 1));
  v_claimed := least(65, greatest(1, coalesce(p_raw_played, 1)));
  v_credited := least(v_claimed, v_max_elapsed);
  if v_credited < 1 then
    return jsonb_build_object('status', 'insufficient_seconds');
  end if;

  select
    coalesce(sum(wl.watched_seconds) filter (where wl.program_id = p_program_id), 0)::bigint,
    coalesce(sum(wl.watched_seconds) filter (where wl.is_counted_for_payout = true), 0)::bigint
  into v_prog_24h_sec, v_valid_24h_sec
  from public.watch_logs wl
  where wl.viewer_id = p_viewer_id
    and wl.recorded_at >= v_now - interval '24 hours';

  v_watch_type := case when p_watch_type in ('paid', 'free', 'self') then p_watch_type else 'free' end;
  v_is_counted := coalesce(p_access_counted, false);

  if v_prog.player_id = p_viewer_id then
    v_watch_type := 'self';
    v_is_counted := false;
  else
    v_program_cap_sec := greatest(coalesce(v_prog.duration_seconds, 60)::bigint * 2, 600);
    if (v_prog_24h_sec + v_credited) > v_program_cap_sec
       or (v_valid_24h_sec + v_credited) > v_daily_valid_cap_sec then
      v_is_counted := false;
    end if;
  end if;

  if v_ws_found then
    update public.watch_sessions
    set
      session_id = p_session_id,
      device_id = p_device_id,
      last_heartbeat_at = v_now,
      accumulated_seconds = accumulated_seconds + v_credited,
      last_seq = p_seq,
      is_active = true
    where id = v_ws.id;
  else
    insert into public.watch_sessions (
      user_id,
      program_id,
      session_id,
      device_id,
      token_jti,
      last_seq,
      started_at,
      last_heartbeat_at,
      accumulated_seconds,
      is_active
    ) values (
      p_viewer_id,
      p_program_id,
      p_session_id,
      p_device_id,
      p_token_jti,
      p_seq,
      to_timestamp(p_token_iat),
      v_now,
      v_credited,
      true
    );
  end if;

  insert into public.watch_logs (
    viewer_id,
    program_id,
    player_id,
    watched_seconds,
    watch_type,
    is_counted_for_payout,
    billing_month,
    verified_by_rpc
  ) values (
    p_viewer_id,
    p_program_id,
    v_prog.player_id,
    v_credited,
    v_watch_type,
    v_is_counted,
    p_billing_month,
    true
  );

  return jsonb_build_object(
    'status', 'ok',
    'persisted', true,
    'creditedSeconds', v_credited,
    'watchType', v_watch_type,
    'isCountedForPayout', v_is_counted
  );
end;
$$;

revoke all on function public.record_verified_watch_heartbeat(uuid, uuid, text, text, text, bigint, integer, integer, text, boolean, text) from public, anon, authenticated;
grant execute on function public.record_verified_watch_heartbeat(uuid, uuid, text, text, text, bigint, integer, integer, text, boolean, text) to service_role;

commit;
