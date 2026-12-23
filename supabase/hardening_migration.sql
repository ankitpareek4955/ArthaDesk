-- ============================================================================
-- ArthaDesk — Pass 1 Production Hardening Migration
-- Adds:
--   1. public.api_rate_limits + check_api_rate_limit() RPC (for /api/chat & /api/proof)
--   2. public.broker_fee_profiles (per-broker editable statutory fees + effective date)
--   3. public.delete_my_desk_data() RPC (double-confirmed user data reset)
-- Safe & non-breaking: run in Supabase SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. API Per-User / Per-IP Fixed-Window Rate Limit Table & RPC
-- ----------------------------------------------------------------------------
create table if not exists public.api_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.api_rate_limits enable row level security;
-- No direct client policies: only accessible via SECURITY DEFINER RPC or service_role.

create or replace function public.check_api_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_window interval := make_interval(secs => greatest(1, p_window_seconds));
  v_row public.api_rate_limits%rowtype;
  v_elapsed integer;
begin
  if p_bucket_key is null or length(trim(p_bucket_key)) = 0 then
    allowed := true;
    remaining := greatest(0, p_max_requests - 1);
    retry_after_seconds := 0;
    return next;
    return;
  end if;

  insert into public.api_rate_limits as rl (
    bucket_key,
    window_started_at,
    request_count,
    updated_at
  )
  values (
    p_bucket_key,
    v_now,
    1,
    v_now
  )
  on conflict (bucket_key) do update
    set
      window_started_at = case
        when v_now - rl.window_started_at >= v_window then v_now
        else rl.window_started_at
      end,
      request_count = case
        when v_now - rl.window_started_at >= v_window then 1
        else rl.request_count + 1
      end,
      updated_at = v_now
  returning * into v_row;

  v_elapsed := greatest(0, floor(extract(epoch from (v_now - v_row.window_started_at)))::integer);

  if v_row.request_count > p_max_requests then
    allowed := false;
    remaining := 0;
    retry_after_seconds := greatest(1, p_window_seconds - v_elapsed);
  else
    allowed := true;
    remaining := greatest(0, p_max_requests - v_row.request_count);
    retry_after_seconds := 0;
  end if;

  return next;
end;
$$;

revoke all on function public.check_api_rate_limit(text, integer, integer) from public;
grant execute on function public.check_api_rate_limit(text, integer, integer) to service_role;

-- ----------------------------------------------------------------------------
-- 2. Editable Per-Broker Statutory Fee Profiles (Owner RLS)
-- ----------------------------------------------------------------------------
create table if not exists public.broker_fee_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  broker_name text not null check (broker_name in ('Groww', 'Upstox', 'Angel One', 'Zerodha')),
  effective_date date not null default current_date,
  brokerage_per_order numeric(10,2) not null default 20.00,
  stt_rate_pct numeric(8,5) not null default 0.07500,
  exchange_rate_pct numeric(8,5) not null default 0.03503,
  sebi_rate_pct numeric(8,5) not null default 0.00010,
  stamp_rate_pct numeric(8,5) not null default 0.00150,
  gst_pct numeric(6,2) not null default 18.00,
  updated_at timestamptz not null default now(),
  constraint broker_fee_profiles_user_broker_unique unique (user_id, broker_name)
);

grant select, insert, update, delete on table public.broker_fee_profiles to authenticated;
alter table public.broker_fee_profiles enable row level security;

drop policy if exists "Users can view their own fee profiles" on public.broker_fee_profiles;
create policy "Users can view their own fee profiles"
  on public.broker_fee_profiles
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own fee profiles" on public.broker_fee_profiles;
create policy "Users can insert their own fee profiles"
  on public.broker_fee_profiles
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own fee profiles" on public.broker_fee_profiles;
create policy "Users can update their own fee profiles"
  on public.broker_fee_profiles
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own fee profiles" on public.broker_fee_profiles;
create policy "Users can delete their own fee profiles"
  on public.broker_fee_profiles
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Authenticated User Desk Reset RPC
-- ----------------------------------------------------------------------------
create or replace function public.delete_my_desk_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  delete from public.ledger_entries where user_id = v_uid;
  delete from public.trade_proofs where user_id = v_uid;
  delete from public.ml_risk_logs where user_id = v_uid;
  delete from public.broker_fee_profiles where user_id = v_uid;

  update public.broker_accounts
  set initial_capital = 0,
      margin_utilized = 0
  where user_id = v_uid;
end;
$$;

grant execute on function public.delete_my_desk_data() to authenticated;
