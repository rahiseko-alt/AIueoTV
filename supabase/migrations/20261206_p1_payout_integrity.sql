-- ============================================================================
-- AIUEO TV: P1 Payout Integrity & Anomaly Detection Migration
-- 1. Extend monthly_payout_snapshots with payout settlement status/timestamps
-- 2. Add monthly viewer/player index on watch_logs for anomaly detection
-- 3. Tighten daily valid watch cap (8h -> 4h) in record_verified_watch_heartbeat
--    to limit automated playback farming share capture
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

-- 1. Monthly Payout Snapshots: settlement status tracking
alter table public.monthly_payout_snapshots
  add column if not exists status text not null default 'closed';

alter table public.monthly_payout_snapshots
  add column if not exists paid_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.monthly_payout_snapshots'::regclass
      and c.contype = 'c'
      and a.attname = 'status'
  ) then
    alter table public.monthly_payout_snapshots
      add constraint monthly_payout_snapshots_status_check
      check (status in ('closed', 'paid'));
  end if;
end $$;

-- 2. Index for monthly anomaly detection queries (viewer + player concentration)
create index if not exists idx_watch_logs_month_viewer_player
  on public.watch_logs (billing_month, viewer_id, player_id)
  where is_counted_for_payout = true;

-- 3. Tighten daily valid watch cap per account from 8h (28800s) to 4h (14400s)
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
  v_daily_valid_cap_sec constant bigint := 14400;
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
