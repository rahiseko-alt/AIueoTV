-- ============================================================================
-- AIUEO TV: CRM & Role-Based Access Control (RBAC) Database Schema (PostgreSQL / Supabase)
-- 1-ID Multi-Role Architecture (Viewer / Player / Referrer / Operator CRM)
-- + Free Access Tiers (none / two_weeks / unlimited)
-- + Payout-Eligible vs Free Watch Tracking
-- + Single Active Session & Max-2-Device Anti-Sharing Enforcement
-- ============================================================================

-- 1. Profiles (1-ID Multi-Role + 紹介者ロック + 無料視聴権限)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  is_player boolean not null default false,
  is_referrer boolean not null default false,
  is_admin boolean not null default false,
  referral_code text unique,
  referred_by_user_id uuid references public.profiles(id) on delete set null,
  subscription_status text not null default 'none' check (subscription_status in ('active', 'canceled', 'past_due', 'none')),
  free_access_type text not null default 'two_weeks' check (free_access_type in ('none', 'two_weeks', 'unlimited')),
  free_access_expires_at timestamptz default (now() + interval '14 days'),
  count_free_watch_for_payout boolean not null default false,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  bank_status text not null default 'unregistered' check (bank_status in ('registered', 'unregistered')),
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe idempotent migration for existing deployments
alter table public.profiles
  add column if not exists free_access_type text not null default 'two_weeks';
alter table public.profiles
  add column if not exists free_access_expires_at timestamptz default (now() + interval '14 days');
alter table public.profiles
  add column if not exists count_free_watch_for_payout boolean not null default false;
alter table public.profiles
  add column if not exists avatar_url text;

create or replace function public.lock_referred_by()
returns trigger language plpgsql as $$
begin
  if old.referred_by_user_id is not null and new.referred_by_user_id is distinct from old.referred_by_user_id then
    raise exception 'referred_by_user_id is immutable once assigned';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_lock_referred_by on public.profiles;
create trigger trg_lock_referred_by
  before update on public.profiles
  for each row execute function public.lock_referred_by();

-- 新規ユーザー登録時に自動で profiles を作成（初期値: 2週間無料、無料視聴は原則非カウント）
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (
    id,
    email,
    display_name,
    referral_code,
    free_access_type,
    free_access_expires_at,
    count_free_watch_for_payout
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    upper(substr(replace(new.id::text, '-', ''), 1, 8)),
    'two_weeks',
    now() + interval '14 days',
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Programs (番組)
create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  video_url text not null,
  thumbnail_url text,
  duration_seconds integer not null check (duration_seconds > 0),
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Watch Logs (視聴分数ログ: 有料/無料・分配カウント対象フラグ付き)
create table if not exists public.watch_logs (
  id bigserial primary key,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  watched_seconds integer not null check (watched_seconds > 0),
  watch_type text not null default 'paid' check (watch_type in ('paid', 'free')),
  is_counted_for_payout boolean not null default true,
  billing_month text not null,
  recorded_at timestamptz not null default now()
);

alter table public.watch_logs
  add column if not exists watch_type text not null default 'paid';
alter table public.watch_logs
  add column if not exists is_counted_for_payout boolean not null default true;

create index if not exists idx_watch_logs_month_player on public.watch_logs (billing_month, player_id);

-- 4. Comments (コメント)
create table if not exists public.comments (
  id bigserial primary key,
  program_id uuid not null references public.programs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

-- 5. User Devices (登録端末上限: 最大2台/アカウント)
create table if not exists public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  device_label text not null,
  user_agent text,
  ip_hash text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  is_revoked boolean not null default false,
  unique (user_id, device_id)
);

create index if not exists idx_user_devices_user_active on public.user_devices (user_id, is_revoked);

-- 6. User Active Sessions (同時接続禁止: 後勝ち1セッション + 使い回し疑い検知)
create table if not exists public.user_sessions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  active_session_id text not null,
  active_device_id text not null,
  active_device_label text not null,
  active_ip_hash text,
  last_heartbeat_at timestamptz not null default now(),
  switch_count_24h integer not null default 0,
  last_switched_at timestamptz,
  suspicious_sharing_flag boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 7. CRM Views (分配集計: 有料契約のみ売上・報酬対象)
create or replace view public.v_active_referrals as
select
  r.id as referrer_id,
  r.display_name as referrer_name,
  v.id as viewer_id,
  v.display_name as viewer_name,
  v.joined_at,
  200 as monthly_reward_jpy
from public.profiles v
join public.profiles r on r.id = v.referred_by_user_id
where v.subscription_status = 'active';

create or replace view public.v_monthly_ledger as
select
  count(*) filter (where subscription_status = 'active') as active_members,
  count(*) filter (where subscription_status = 'active' and referred_by_user_id is not null) as referred_active_members,
  count(*) filter (where subscription_status = 'active' and referred_by_user_id is null) as direct_active_members,
  count(*) filter (where subscription_status = 'active') * 1000 as total_revenue_jpy,
  count(*) filter (where subscription_status = 'active') * 600 as player_pool_jpy,
  count(*) filter (where subscription_status = 'active' and referred_by_user_id is not null) * 200 as referrer_pool_jpy,
  (count(*) filter (where subscription_status = 'active' and referred_by_user_id is not null) * 200)
    + (count(*) filter (where subscription_status = 'active' and referred_by_user_id is null) * 400) as operator_pool_jpy
from public.profiles;

-- 8. Row Level Security (アクセス制限)
alter table public.profiles enable row level security;
alter table public.programs enable row level security;
alter table public.watch_logs enable row level security;
alter table public.comments enable row level security;
alter table public.user_devices enable row level security;
alter table public.user_sessions enable row level security;

create or replace function public.is_operator_admin()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and is_admin = true
  );
$$;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);

drop policy if exists "Referrers can view their active invitees only" on public.profiles;
create policy "Referrers can view their active invitees only" on public.profiles for select
  using (referred_by_user_id = auth.uid() and subscription_status = 'active' and exists (select 1 from public.profiles me where me.id = auth.uid() and me.is_referrer = true));

drop policy if exists "Admins can view and update all profiles" on public.profiles;
create policy "Admins can view and update all profiles" on public.profiles for all using (public.is_operator_admin()) with check (public.is_operator_admin());

drop policy if exists "Anyone can view published programs" on public.programs;
create policy "Anyone can view published programs" on public.programs for select using (is_published = true or player_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Players can insert own programs only" on public.programs;
create policy "Players can insert own programs only" on public.programs for insert with check (player_id = auth.uid() and exists (select 1 from public.profiles me where me.id = auth.uid() and me.is_player = true));

drop policy if exists "Players can update own programs only" on public.programs;
create policy "Players can update own programs only" on public.programs for update using (player_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Players can delete own programs only" on public.programs;
create policy "Players can delete own programs only" on public.programs for delete using (player_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Viewers can insert own watch logs" on public.watch_logs;
create policy "Viewers can insert own watch logs" on public.watch_logs for insert with check (viewer_id = auth.uid());

drop policy if exists "Players see own program watch logs; Admins see all" on public.watch_logs;
create policy "Players see own program watch logs; Admins see all" on public.watch_logs for select using (player_id = auth.uid() or viewer_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Anyone can view comments" on public.comments;
create policy "Anyone can view comments" on public.comments for select using (true);

drop policy if exists "Authenticated users can insert comments" on public.comments;
create policy "Authenticated users can insert comments" on public.comments for insert with check (user_id = auth.uid());

drop policy if exists "Admins can manage comments" on public.comments;
create policy "Admins can manage comments" on public.comments for all using (public.is_operator_admin());

drop policy if exists "Users view own devices" on public.user_devices;
create policy "Users view own devices" on public.user_devices for select using (user_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Admins manage all devices" on public.user_devices;
create policy "Admins manage all devices" on public.user_devices for all using (public.is_operator_admin()) with check (public.is_operator_admin());

drop policy if exists "Users view own session" on public.user_sessions;
create policy "Users view own session" on public.user_sessions for select using (user_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Admins manage all sessions" on public.user_sessions;
create policy "Admins manage all sessions" on public.user_sessions for all using (public.is_operator_admin()) with check (public.is_operator_admin());
