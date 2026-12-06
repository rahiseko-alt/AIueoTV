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

commit;
