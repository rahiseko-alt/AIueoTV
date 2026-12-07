-- ============================================================================
-- AIUEO TV: P2 Watch Summary RPC Pagination Migration (4-6)
-- Adds deterministic pagination (p_limit / p_offset + ORDER BY) to:
--   - get_monthly_program_watch_summary
--   - get_monthly_viewer_watch_summary
--   - get_monthly_player_watch_summary
-- so >1,000 programs, viewers, or players never silently truncate under
-- PostgREST's default 1,000-row limit.
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

drop function if exists public.get_monthly_program_watch_summary(text);

create or replace function public.get_monthly_program_watch_summary(
  p_billing_month text,
  p_limit integer default 1000,
  p_offset integer default 0
)
returns table (
  program_id uuid,
  valid_seconds bigint,
  free_seconds bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    wl.program_id,
    coalesce(sum(wl.watched_seconds) filter (where wl.is_counted_for_payout = true), 0)::bigint as valid_seconds,
    coalesce(sum(wl.watched_seconds) filter (where wl.is_counted_for_payout is not true), 0)::bigint as free_seconds
  from public.watch_logs wl
  where wl.billing_month = p_billing_month
  group by wl.program_id
  order by wl.program_id asc
  limit greatest(1, least(coalesce(p_limit, 1000), 5000))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.get_monthly_program_watch_summary(text, integer, integer) from public, anon, authenticated;
grant execute on function public.get_monthly_program_watch_summary(text, integer, integer) to service_role;

drop function if exists public.get_monthly_viewer_watch_summary(text);

create or replace function public.get_monthly_viewer_watch_summary(
  p_billing_month text,
  p_limit integer default 1000,
  p_offset integer default 0
)
returns table (
  viewer_id uuid,
  total_seconds bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    wl.viewer_id,
    coalesce(sum(wl.watched_seconds), 0)::bigint as total_seconds
  from public.watch_logs wl
  where wl.billing_month = p_billing_month
  group by wl.viewer_id
  order by wl.viewer_id asc
  limit greatest(1, least(coalesce(p_limit, 1000), 5000))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.get_monthly_viewer_watch_summary(text, integer, integer) from public, anon, authenticated;
grant execute on function public.get_monthly_viewer_watch_summary(text, integer, integer) to service_role;

drop function if exists public.get_monthly_player_watch_summary(text);

create or replace function public.get_monthly_player_watch_summary(
  p_billing_month text,
  p_limit integer default 1000,
  p_offset integer default 0
)
returns table (
  player_id uuid,
  valid_seconds bigint,
  free_seconds bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    wl.player_id,
    coalesce(sum(wl.watched_seconds) filter (where wl.is_counted_for_payout = true), 0)::bigint as valid_seconds,
    coalesce(sum(wl.watched_seconds) filter (where wl.is_counted_for_payout is not true), 0)::bigint as free_seconds
  from public.watch_logs wl
  where wl.billing_month = p_billing_month
  group by wl.player_id
  order by wl.player_id asc
  limit greatest(1, least(coalesce(p_limit, 1000), 5000))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.get_monthly_player_watch_summary(text, integer, integer) from public, anon, authenticated;
grant execute on function public.get_monthly_player_watch_summary(text, integer, integer) to service_role;

commit;
