-- ============================================================================
-- TradeLedger IN - Supabase PostgreSQL Schema, RLS Policies & Auto-Seed Trigger
-- Run this migration in the Supabase SQL Editor (Project -> SQL Editor -> New Query)
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Broker Accounts Table
-- ----------------------------------------------------------------------------
create table if not exists public.broker_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  broker_name text not null check (broker_name in ('Groww', 'Upstox', 'Angel One', 'Zerodha')),
  is_primary boolean not null default false,
  initial_capital numeric(12,2) not null default 0,
  margin_utilized numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  constraint broker_accounts_user_broker_unique unique (user_id, broker_name)
);

-- Ensure at most one primary broker per user
create unique index if not exists broker_accounts_one_primary_per_user_idx
  on public.broker_accounts (user_id)
  where is_primary = true;

create index if not exists broker_accounts_user_id_idx
  on public.broker_accounts (user_id);

-- ----------------------------------------------------------------------------
-- 2. Unified Ledger Entries Table
-- ----------------------------------------------------------------------------
create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  broker_id uuid not null references public.broker_accounts(id) on delete cascade,
  entry_date date not null,
  entry_type text not null check (entry_type in ('TRADE', 'DEPOSIT', 'WITHDRAWAL', 'HOLIDAY')),
  segment text,
  gross_amount numeric(12,2) not null default 0,
  charges numeric(12,2) not null default 0,
  net_amount numeric(12,2) not null default 0,
  margin_used numeric(12,2) not null default 0,
  strategy text,
  mistake_tag text,
  is_expiry_day boolean not null default false,
  chart_image text,
  tax_breakdown jsonb,
  notes text,
  tags text[] not null default '{}',
  external_ref text,
  created_at timestamptz not null default now()
);

-- Safe idempotent column additions for existing databases
alter table public.ledger_entries
  add column if not exists margin_used numeric(12,2) not null default 0;
alter table public.ledger_entries
  add column if not exists strategy text;
alter table public.ledger_entries
  add column if not exists mistake_tag text;
alter table public.ledger_entries
  add column if not exists is_expiry_day boolean not null default false;
alter table public.ledger_entries
  add column if not exists chart_image text;
alter table public.ledger_entries
  add column if not exists tax_breakdown jsonb;

create index if not exists ledger_entries_user_date_idx
  on public.ledger_entries (user_id, entry_date asc, created_at asc);

create index if not exists ledger_entries_broker_idx
  on public.ledger_entries (broker_id, entry_date asc);

-- Prevent duplicate automated syncs or imports when external_ref is provided
create unique index if not exists ledger_entries_external_ref_unique_idx
  on public.ledger_entries (user_id, broker_id, external_ref)
  where external_ref is not null;

-- ----------------------------------------------------------------------------
-- 3. Table Privileges & Row Level Security (RLS)
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.broker_accounts to authenticated;
grant select, insert, update, delete on table public.ledger_entries to authenticated;

alter table public.broker_accounts enable row level security;
alter table public.ledger_entries enable row level security;

-- broker_accounts policies
drop policy if exists "Users can view their own broker accounts" on public.broker_accounts;
create policy "Users can view their own broker accounts"
  on public.broker_accounts
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own broker accounts" on public.broker_accounts;
create policy "Users can insert their own broker accounts"
  on public.broker_accounts
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own broker accounts" on public.broker_accounts;
create policy "Users can update their own broker accounts"
  on public.broker_accounts
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own broker accounts" on public.broker_accounts;
create policy "Users can delete their own broker accounts"
  on public.broker_accounts
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- ledger_entries policies
drop policy if exists "Users can view their own ledger entries" on public.ledger_entries;
create policy "Users can view their own ledger entries"
  on public.ledger_entries
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own ledger entries" on public.ledger_entries;
create policy "Users can insert their own ledger entries"
  on public.ledger_entries
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.broker_accounts b
      where b.id = broker_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "Users can update their own ledger entries" on public.ledger_entries;
create policy "Users can update their own ledger entries"
  on public.ledger_entries
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.broker_accounts b
      where b.id = broker_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete their own ledger entries" on public.ledger_entries;
create policy "Users can delete their own ledger entries"
  on public.ledger_entries
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 4. Auto-Seed Default Brokers on New User Signup (Respecting Primary Broker)
-- ----------------------------------------------------------------------------
create or replace function public.seed_default_brokers_for_user(
  target_user_id uuid,
  preferred_primary text default 'Groww'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  primary_choice text := case
    when preferred_primary in ('Groww', 'Upstox', 'Angel One', 'Zerodha')
      then preferred_primary
    else 'Groww'
  end;
begin
  insert into public.broker_accounts (user_id, broker_name, is_primary, initial_capital)
  values
    (target_user_id, 'Groww', primary_choice = 'Groww', 0),
    (target_user_id, 'Upstox', primary_choice = 'Upstox', 0),
    (target_user_id, 'Angel One', primary_choice = 'Angel One', 0),
    (target_user_id, 'Zerodha', primary_choice = 'Zerodha', 0)
  on conflict (user_id, broker_name) do nothing;
end;
$$;

create or replace function public.handle_new_user_brokers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta_primary text := coalesce(new.raw_user_meta_data->>'primary_broker', 'Groww');
begin
  perform public.seed_default_brokers_for_user(new.id, meta_primary);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_seed_brokers on auth.users;
create trigger on_auth_user_created_seed_brokers
  after insert on auth.users
  for each row
  execute function public.handle_new_user_brokers();

-- Optional RPC callable by authenticated clients if accounts were deleted or pre-existed
create or replace function public.ensure_user_brokers()
returns setof public.broker_accounts
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  meta_primary text := coalesce(auth.jwt()->'user_metadata'->>'primary_broker', 'Groww');
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  perform public.seed_default_brokers_for_user(uid, meta_primary);

  return query
  select * from public.broker_accounts
  where user_id = uid
  order by is_primary desc, created_at asc;
end;
$$;

grant execute on function public.ensure_user_brokers() to authenticated;

-- ----------------------------------------------------------------------------
-- 5. ArthaChat AI Strategy Vault (public.bot_strategies)
-- ----------------------------------------------------------------------------
create table if not exists public.bot_strategies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null default 'Option Buying',
  market_regime text not null default 'Trending' check (market_regime in ('Trending', 'Sideways', 'Volatile', 'Expiry Day')),
  instruments text[] not null default '{}',
  timeframe text not null default '5m',
  entry_rules text not null default '',
  sl_target_rules text not null default '',
  avoid_conditions text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint bot_strategies_user_name_unique unique (user_id, name)
);

create index if not exists bot_strategies_user_id_idx
  on public.bot_strategies (user_id, created_at asc);

grant select, insert, update, delete on table public.bot_strategies to authenticated;

alter table public.bot_strategies enable row level security;

drop policy if exists "Users can view their own bot strategies" on public.bot_strategies;
create policy "Users can view their own bot strategies"
  on public.bot_strategies
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own bot strategies" on public.bot_strategies;
create policy "Users can insert their own bot strategies"
  on public.bot_strategies
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own bot strategies" on public.bot_strategies;
create policy "Users can update their own bot strategies"
  on public.bot_strategies
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own bot strategies" on public.bot_strategies;
create policy "Users can delete their own bot strategies"
  on public.bot_strategies
  for delete
  to authenticated
  using (auth.uid() = user_id);
