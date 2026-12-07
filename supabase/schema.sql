-- ============================================================================
-- AIUEO TV: CRM & Role-Based Access Control (RBAC) Database Schema (PostgreSQL / Supabase)
-- 1-ID Multi-Role Architecture (Viewer / Player / Referrer / Operator CRM)
-- + Free Access Tiers (none / two_weeks / unlimited)
-- + Payout-Eligible vs Free Watch Tracking (Fail-Closed)
-- + Single Active Session & Max-2-Device Anti-Sharing Enforcement
-- + Audit Logs, Payment Transactions, Monthly Payout Snapshots & Watch Sessions
-- ============================================================================

-- 1. Profiles (1-ID Multi-Role + 紹介者ロック + 無料視聴権限 + 課金ソース)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  avatar_url text,
  is_player boolean not null default false,
  is_referrer boolean not null default false,
  is_admin boolean not null default false,
  referral_code text unique,
  referred_by_user_id uuid references public.profiles(id) on delete set null,
  subscription_status text not null default 'none' check (subscription_status in ('active', 'canceled', 'past_due', 'none')),
  billing_source text not null default 'none' check (billing_source in ('none', 'stripe', 'manual_comp', 'manual_test')),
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
alter table public.profiles
  add column if not exists billing_source text not null default 'none';

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.profiles'::regclass
      and c.contype = 'c'
      and a.attname = 'billing_source'
  ) then
    alter table public.profiles
      add constraint profiles_billing_source_check
      check (billing_source in ('none', 'stripe', 'manual_comp', 'manual_test'));
  end if;
end $$;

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
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.programs
  add column if not exists deleted_at timestamptz;

-- 3. Watch Logs (視聴分数ログ: フェイルクローズ既定 & 確定根拠保全)
create table if not exists public.watch_logs (
  id bigserial primary key,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete restrict,
  player_id uuid not null references public.profiles(id) on delete restrict,
  watched_seconds integer not null check (watched_seconds > 0),
  watch_type text not null default 'free' check (watch_type in ('paid', 'free', 'self')),
  is_counted_for_payout boolean not null default false,
  billing_month text not null,
  recorded_at timestamptz not null default now()
);

alter table public.watch_logs
  add column if not exists watch_type text not null default 'free';
alter table public.watch_logs
  alter column watch_type set default 'free';
alter table public.watch_logs
  add column if not exists is_counted_for_payout boolean not null default false;
alter table public.watch_logs
  alter column is_counted_for_payout set default false;

do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.watch_logs'::regclass
      and c.contype = 'c'
      and a.attname = 'watch_type'
  loop
    execute format('alter table public.watch_logs drop constraint if exists %I', r.conname);
  end loop;

  alter table public.watch_logs
    add constraint watch_logs_watch_type_check
    check (watch_type in ('paid', 'free', 'self'));

  -- watch_logs.program_id -> programs(id) ON DELETE RESTRICT
  if exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.watch_logs'::regclass
      and c.contype = 'f'
      and a.attname = 'program_id'
      and c.confdeltype <> 'r'
  ) then
    for r in
      select c.conname
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      where c.conrelid = 'public.watch_logs'::regclass
        and c.contype = 'f'
        and a.attname = 'program_id'
    loop
      execute format('alter table public.watch_logs drop constraint if exists %I', r.conname);
    end loop;

    alter table public.watch_logs
      add constraint watch_logs_program_id_fkey
      foreign key (program_id) references public.programs(id) on delete restrict;
  end if;

  -- watch_logs.player_id -> profiles(id) ON DELETE RESTRICT
  if exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.watch_logs'::regclass
      and c.contype = 'f'
      and a.attname = 'player_id'
      and c.confdeltype <> 'r'
  ) then
    for r in
      select c.conname
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      where c.conrelid = 'public.watch_logs'::regclass
        and c.contype = 'f'
        and a.attname = 'player_id'
    loop
      execute format('alter table public.watch_logs drop constraint if exists %I', r.conname);
    end loop;

    alter table public.watch_logs
      add constraint watch_logs_player_id_fkey
      foreign key (player_id) references public.profiles(id) on delete restrict;
  end if;
end $$;

create index if not exists idx_watch_logs_month_player on public.watch_logs (billing_month, player_id);
create index if not exists idx_watch_logs_viewer_recorded on public.watch_logs (viewer_id, recorded_at desc);
create index if not exists idx_watch_logs_month_program on public.watch_logs (billing_month, program_id);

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

-- 7. Audit Logs, Payment Transactions, Monthly Payout Snapshots & Watch Sessions
create table if not exists public.admin_audit_logs (
  id bigserial primary key,
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text not null,
  before_data jsonb,
  after_data jsonb,
  ip_hash text,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created_at on public.admin_audit_logs (created_at desc);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  provider text not null default 'stripe',
  provider_event_id text unique,
  provider_invoice_id text,
  amount_jpy integer not null check (amount_jpy >= 0),
  status text not null check (status in ('paid', 'refunded', 'failed', 'void')),
  billing_month text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_transactions_user_month on public.payment_transactions (user_id, billing_month);

create table if not exists public.monthly_payout_snapshots (
  id uuid primary key default gen_random_uuid(),
  billing_month text not null unique,
  active_paid_members integer not null,
  total_revenue_jpy integer not null,
  player_pool_jpy integer not null,
  referrer_pool_jpy integer not null,
  operator_pool_jpy integer not null,
  breakdown jsonb not null default '{}'::jsonb,
  closed_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz not null default now()
);

create table if not exists public.watch_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete restrict,
  session_id text not null,
  device_id text not null,
  token_jti text,
  last_seq integer not null default 0,
  started_at timestamptz not null default now(),
  last_heartbeat_at timestamptz not null default now(),
  accumulated_seconds integer not null default 0,
  is_active boolean not null default true
);

alter table public.watch_sessions
  add column if not exists token_jti text;
alter table public.watch_sessions
  add column if not exists last_seq integer not null default 0;

create index if not exists idx_watch_sessions_user_active on public.watch_sessions (user_id, is_active);
create unique index if not exists idx_watch_sessions_token_jti on public.watch_sessions (token_jti) where token_jti is not null;
create index if not exists idx_watch_logs_viewer_recorded on public.watch_logs (viewer_id, recorded_at desc);

-- 8. CRM Views (分配集計: security_invoker = true + サービスロール専用)
create or replace view public.v_active_referrals
with (security_invoker = true) as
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

create or replace view public.v_monthly_ledger
with (security_invoker = true) as
select
  count(*) filter (where subscription_status = 'active') as active_members,
  count(*) filter (where subscription_status = 'active' and referred_by_user_id is not null) as referred_active_members,
  count(*) filter (where subscription_status = 'active' and referred_by_user_id is null) as direct_active_members,
  count(*) filter (where subscription_status = 'active') * 1000 as total_revenue_jpy,
  count(*) filter (where subscription_status = 'active') * 600 as player_pool_jpy,
  count(*) filter (where subscription_status = 'active' and referred_by_user_id is not null) * 200 as referrer_pool_jpy,
  (count(*) filter (where subscription_status = 'active' and referred_by_user_id is not null) * 200)
    + (count(*) filter (where subscription_status = 'active' and referred_by_user_id is null) * 400) as operator_pool_jpy,
  count(*) filter (where subscription_status = 'active' and billing_source = 'stripe') as stripe_active_members,
  count(*) filter (where subscription_status = 'active' and billing_source = 'stripe') * 1000 as stripe_revenue_jpy,
  count(*) filter (where subscription_status = 'active' and billing_source = 'manual_comp') as manual_comp_active_members
from public.profiles;

revoke all on public.v_active_referrals, public.v_monthly_ledger from anon, authenticated;
grant select on public.v_active_referrals, public.v_monthly_ledger to service_role;

-- 9. Row Level Security (アクセス制限)
alter table public.profiles enable row level security;
alter table public.programs enable row level security;
alter table public.watch_logs enable row level security;
alter table public.comments enable row level security;
alter table public.user_devices enable row level security;
alter table public.user_sessions enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.monthly_payout_snapshots enable row level security;
alter table public.watch_sessions enable row level security;

create or replace function public.is_operator_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and is_admin = true
  );
$$;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);

-- 紹介先プロフィールのPostgREST直接参照を遮断（/api/partner/summary に一本化）
drop policy if exists "Referrers can view their active invitees only" on public.profiles;

drop policy if exists "Admins can view and update all profiles" on public.profiles;
create policy "Admins can view and update all profiles" on public.profiles for all using (public.is_operator_admin()) with check (public.is_operator_admin());

drop policy if exists "Anyone can view published programs" on public.programs;
create policy "Anyone can view published programs" on public.programs
  for select using ((is_published = true and deleted_at is null) or player_id = auth.uid() or public.is_operator_admin());

-- クライアント直接の番組INSERT/UPDATE/DELETEを遮断（API/service_role経由の検証とソフトデリートを強制）
drop policy if exists "Players can insert own programs only" on public.programs;
drop policy if exists "Players can update own programs only" on public.programs;
drop policy if exists "Players can delete own programs only" on public.programs;
drop policy if exists "Admins can manage programs" on public.programs;
create policy "Admins can manage programs" on public.programs
  for all using (public.is_operator_admin()) with check (public.is_operator_admin());

-- PostgREST直叩きでの video_url 抜き取りを防止（必要列のみSELECT許可）
revoke select on public.programs from anon, authenticated;
grant select (id, player_id, title, thumbnail_url, duration_seconds, is_published, deleted_at, created_at)
  on public.programs to anon, authenticated;
grant all on public.programs to service_role;

-- クライアント直INSERTによる視聴水増し遮断（API/service_role経由のみ許可）
drop policy if exists "Viewers can insert own watch logs" on public.watch_logs;

drop policy if exists "Players see own program watch logs; Admins see all" on public.watch_logs;
create policy "Players see own program watch logs; Admins see all" on public.watch_logs for select using (player_id = auth.uid() or viewer_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Anyone can view comments" on public.comments;
create policy "Anyone can view comments" on public.comments
  for select using (
    exists (
      select 1 from public.programs p
      where p.id = program_id
        and p.is_published = true
        and p.deleted_at is null
    )
  );

-- クライアント直接コメントINSERTを遮断（/api/comments に一本化）
drop policy if exists "Authenticated users can insert comments" on public.comments;

drop policy if exists "Admins can manage comments" on public.comments;
create policy "Admins can manage comments" on public.comments
  for all using (public.is_operator_admin()) with check (public.is_operator_admin());

drop policy if exists "Users view own devices" on public.user_devices;
create policy "Users view own devices" on public.user_devices for select using (user_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Admins manage all devices" on public.user_devices;
create policy "Admins manage all devices" on public.user_devices for all using (public.is_operator_admin()) with check (public.is_operator_admin());

drop policy if exists "Users view own session" on public.user_sessions;
create policy "Users view own session" on public.user_sessions for select using (user_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Admins manage all sessions" on public.user_sessions;
create policy "Admins manage all sessions" on public.user_sessions for all using (public.is_operator_admin()) with check (public.is_operator_admin());

drop policy if exists "Admins can view audit logs" on public.admin_audit_logs;
create policy "Admins can view audit logs" on public.admin_audit_logs for select using (public.is_operator_admin());

drop policy if exists "Users view own payment transactions; Admins view all" on public.payment_transactions;
create policy "Users view own payment transactions; Admins view all" on public.payment_transactions
  for select using (user_id = auth.uid() or public.is_operator_admin());

drop policy if exists "Admins can view monthly payout snapshots" on public.monthly_payout_snapshots;
create policy "Admins can view monthly payout snapshots" on public.monthly_payout_snapshots
  for select using (public.is_operator_admin());

drop policy if exists "Users view own watch sessions; Admins view all" on public.watch_sessions;
create policy "Users view own watch sessions; Admins view all" on public.watch_sessions
  for select using (user_id = auth.uid() or public.is_operator_admin());

-- 10. SQL RPCs (集計・排他制御: service_role 専用)
create or replace function public.get_monthly_program_watch_summary(p_billing_month text)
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
  group by wl.program_id;
$$;

create or replace function public.get_monthly_viewer_watch_summary(p_billing_month text)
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
  group by wl.viewer_id;
$$;

create or replace function public.get_monthly_player_watch_summary(p_billing_month text)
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
  group by wl.player_id;
$$;

create or replace function public.claim_or_heartbeat_session(
  p_user_id uuid,
  p_device_id text,
  p_session_id text,
  p_device_label text,
  p_user_agent text,
  p_ip_hash text,
  p_action text,
  p_max_devices integer default 2,
  p_suspicious_threshold integer default 4
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_action text := coalesce(nullif(btrim(p_action), ''), 'heartbeat');
  v_label text := left(coalesce(nullif(btrim(p_device_label), ''), 'ブラウザ'), 80);
  v_ua text := left(coalesce(p_user_agent, ''), 200);
  v_max_devices integer := greatest(1, coalesce(p_max_devices, 2));
  v_threshold integer := greatest(1, coalesce(p_suspicious_threshold, 4));
  v_is_known_device boolean := false;
  v_active_device_count integer := 0;
  v_devices jsonb := '[]'::jsonb;
  v_session public.user_sessions%rowtype;
  v_has_session boolean := false;
  v_next_switch_count integer := 0;
  v_next_suspicious boolean := false;
  v_next_last_switched_at timestamptz := null;
  v_switched_device boolean := false;
  v_switched_ip boolean := false;
begin
  if v_action not in ('claim', 'heartbeat', 'release') then
    raise exception 'Unsupported session action: %', v_action;
  end if;

  -- Serialize concurrent session requests for the same user (TOCTOU prevention)
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then
    return jsonb_build_object('status', 'user_not_found');
  end if;

  select exists (
    select 1
    from public.user_devices d
    where d.user_id = p_user_id
      and d.device_id = p_device_id
      and d.is_revoked = false
  ) into v_is_known_device;

  if not v_is_known_device and v_action <> 'release' then
    select count(*)
    into v_active_device_count
    from public.user_devices d
    where d.user_id = p_user_id
      and d.is_revoked = false;

    if v_active_device_count >= v_max_devices then
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'deviceId', d.device_id,
            'deviceLabel', d.device_label,
            'firstSeenAt', d.first_seen_at,
            'lastSeenAt', d.last_seen_at,
            'ipHash', d.ip_hash
          )
          order by d.last_seen_at desc
        ),
        '[]'::jsonb
      )
      into v_devices
      from public.user_devices d
      where d.user_id = p_user_id
        and d.is_revoked = false;

      return jsonb_build_object(
        'status', 'device_limit_exceeded',
        'maxDevices', v_max_devices,
        'devices', v_devices
      );
    end if;

    insert into public.user_devices (
      user_id,
      device_id,
      device_label,
      user_agent,
      ip_hash,
      first_seen_at,
      last_seen_at,
      is_revoked
    )
    values (
      p_user_id,
      p_device_id,
      v_label,
      v_ua,
      p_ip_hash,
      v_now,
      v_now,
      false
    )
    on conflict (user_id, device_id) do update set
      device_label = excluded.device_label,
      user_agent = excluded.user_agent,
      ip_hash = excluded.ip_hash,
      first_seen_at = case when public.user_devices.is_revoked then v_now else public.user_devices.first_seen_at end,
      last_seen_at = v_now,
      is_revoked = false;
  elsif v_is_known_device then
    update public.user_devices
    set device_label = v_label,
        user_agent = case when v_ua <> '' then v_ua else user_agent end,
        ip_hash = p_ip_hash,
        last_seen_at = v_now
    where user_id = p_user_id
      and device_id = p_device_id
      and is_revoked = false;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'deviceId', d.device_id,
        'deviceLabel', d.device_label,
        'firstSeenAt', d.first_seen_at,
        'lastSeenAt', d.last_seen_at,
        'ipHash', d.ip_hash
      )
      order by d.last_seen_at desc
    ),
    '[]'::jsonb
  )
  into v_devices
  from public.user_devices d
  where d.user_id = p_user_id
    and d.is_revoked = false;

  select *
  into v_session
  from public.user_sessions
  where user_id = p_user_id;
  v_has_session := found;

  if v_action = 'release' then
    if v_has_session and v_session.active_session_id = p_session_id then
      update public.user_sessions
      set active_session_id = '',
          updated_at = v_now
      where user_id = p_user_id;
    end if;

    return jsonb_build_object('status', 'released');
  end if;

  if v_action = 'heartbeat' then
    if v_has_session
       and coalesce(v_session.active_session_id, '') <> ''
       and v_session.active_session_id <> p_session_id then
      return jsonb_build_object(
        'status', 'kicked',
        'activeDeviceLabel', coalesce(nullif(v_session.active_device_label, ''), '別の端末'),
        'activeDeviceId', v_session.active_device_id
      );
    end if;

    if not v_has_session then
      insert into public.user_sessions (
        user_id,
        active_session_id,
        active_device_id,
        active_device_label,
        active_ip_hash,
        last_heartbeat_at,
        switch_count_24h,
        suspicious_sharing_flag,
        updated_at
      )
      values (
        p_user_id,
        p_session_id,
        p_device_id,
        v_label,
        p_ip_hash,
        v_now,
        0,
        false,
        v_now
      )
      returning * into v_session;
    else
      update public.user_sessions
      set active_session_id = p_session_id,
          active_device_id = p_device_id,
          active_device_label = v_label,
          active_ip_hash = p_ip_hash,
          last_heartbeat_at = v_now,
          updated_at = v_now
      where user_id = p_user_id
      returning * into v_session;
    end if;

    return jsonb_build_object(
      'status', 'ok',
      'devices', v_devices,
      'sessionSummary', jsonb_build_object(
        'hasActiveSession', coalesce(v_session.active_session_id, '') <> '',
        'activeDeviceId', v_session.active_device_id,
        'activeDeviceLabel', v_session.active_device_label,
        'lastHeartbeatAt', v_session.last_heartbeat_at,
        'switchCount24h', coalesce(v_session.switch_count_24h, 0),
        'suspiciousSharingFlag', coalesce(v_session.suspicious_sharing_flag, false)
      )
    );
  end if;

  -- v_action = 'claim'
  if v_has_session then
    v_next_switch_count := coalesce(v_session.switch_count_24h, 0);
    v_next_suspicious := coalesce(v_session.suspicious_sharing_flag, false);
    v_next_last_switched_at := v_session.last_switched_at;

    v_switched_device := v_session.active_device_id is distinct from p_device_id;
    v_switched_ip := coalesce(v_session.active_ip_hash, '') <> ''
                     and coalesce(p_ip_hash, '') <> ''
                     and v_session.active_ip_hash is distinct from p_ip_hash;

    if v_switched_device or v_switched_ip then
      if v_session.last_switched_at is not null
         and (v_now - v_session.last_switched_at) <= interval '24 hours' then
        v_next_switch_count := v_next_switch_count + 1;
      else
        v_next_switch_count := 1;
      end if;
      v_next_last_switched_at := v_now;
      if v_next_switch_count >= v_threshold then
        v_next_suspicious := true;
      end if;
    end if;
  end if;

  insert into public.user_sessions (
    user_id,
    active_session_id,
    active_device_id,
    active_device_label,
    active_ip_hash,
    last_heartbeat_at,
    switch_count_24h,
    last_switched_at,
    suspicious_sharing_flag,
    updated_at
  )
  values (
    p_user_id,
    p_session_id,
    p_device_id,
    v_label,
    p_ip_hash,
    v_now,
    v_next_switch_count,
    v_next_last_switched_at,
    v_next_suspicious,
    v_now
  )
  on conflict (user_id) do update set
    active_session_id = excluded.active_session_id,
    active_device_id = excluded.active_device_id,
    active_device_label = excluded.active_device_label,
    active_ip_hash = excluded.active_ip_hash,
    last_heartbeat_at = excluded.last_heartbeat_at,
    switch_count_24h = excluded.switch_count_24h,
    last_switched_at = excluded.last_switched_at,
    suspicious_sharing_flag = excluded.suspicious_sharing_flag,
    updated_at = excluded.updated_at
  returning * into v_session;

  return jsonb_build_object(
    'status', 'ok',
    'devices', v_devices,
    'sessionSummary', jsonb_build_object(
      'hasActiveSession', coalesce(v_session.active_session_id, '') <> '',
      'activeDeviceId', v_session.active_device_id,
      'activeDeviceLabel', v_session.active_device_label,
      'lastHeartbeatAt', v_session.last_heartbeat_at,
      'switchCount24h', coalesce(v_session.switch_count_24h, 0),
      'suspiciousSharingFlag', coalesce(v_session.suspicious_sharing_flag, false)
    )
  );
end;
$$;

revoke all on function public.get_monthly_program_watch_summary(text) from public, anon, authenticated;
grant execute on function public.get_monthly_program_watch_summary(text) to service_role;

revoke all on function public.get_monthly_viewer_watch_summary(text) from public, anon, authenticated;
grant execute on function public.get_monthly_viewer_watch_summary(text) to service_role;

revoke all on function public.get_monthly_player_watch_summary(text) from public, anon, authenticated;
grant execute on function public.get_monthly_player_watch_summary(text) to service_role;

revoke all on function public.claim_or_heartbeat_session(uuid, text, text, text, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_or_heartbeat_session(uuid, text, text, text, text, text, text, integer, integer) to service_role;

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
  v_ws record;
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
    billing_month
  ) values (
    p_viewer_id,
    p_program_id,
    v_prog.player_id,
    v_credited,
    v_watch_type,
    v_is_counted,
    p_billing_month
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
