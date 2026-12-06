-- ============================================================================
-- AIUEO TV: P1 Stripe Billing Integration Migration
-- Adds stripe_customer_id and stripe_subscription_id columns to profiles
-- for authoritative webhook synchronization with payment_transactions.
-- Idempotent migration safe for repeated execution on existing production DBs.
-- ============================================================================

begin;

alter table public.profiles
  add column if not exists stripe_customer_id text;

alter table public.profiles
  add column if not exists stripe_subscription_id text;

create unique index if not exists idx_profiles_stripe_customer_id
  on public.profiles (stripe_customer_id)
  where stripe_customer_id is not null;

create unique index if not exists idx_profiles_stripe_subscription_id
  on public.profiles (stripe_subscription_id)
  where stripe_subscription_id is not null;

-- Full-event Stripe webhook idempotency store (prevents replay of non-invoice events)
create table if not exists public.stripe_webhook_events (
  event_id text primary key,
  event_type text not null,
  event_created bigint not null default 0,
  processed_at timestamptz not null default now()
);

alter table public.stripe_webhook_events enable row level security;
revoke all on table public.stripe_webhook_events from public, anon, authenticated;
grant select, insert, delete on table public.stripe_webhook_events to service_role;

-- Full-table DB-side monthly viewer/player aggregation for watch anomaly detection
-- (eliminates PostgREST 1,000-row silent truncation)
create or replace function public.get_monthly_viewer_player_watch_summary(
  p_billing_month text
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
  group by wl.viewer_id, wl.player_id;
$$;

revoke all on function public.get_monthly_viewer_player_watch_summary(text) from public, anon, authenticated;
grant execute on function public.get_monthly_viewer_player_watch_summary(text) to service_role;

commit;
