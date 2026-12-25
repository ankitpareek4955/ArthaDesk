-- ============================================================================
-- ArthaDesk — Prepaid Razorpay Pro Pass Billing Migration
-- Adds:
--   1. public.billing_plans (server-trusted INR prepaid pass catalog)
--   2. public.payment_orders (user order ledger; service-role writes only)
--   3. public.billing_webhook_events (idempotent webhook replay ledger)
--   4. public.user_entitlements (active Pro Pass expiry per user)
--   5. public.fulfill_payment_order() SECURITY DEFINER atomic RPC
-- Safe & idempotent: run in Supabase SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Billing Plans (Server-Side Source of Truth for Pricing & Duration)
-- ----------------------------------------------------------------------------
create table if not exists public.billing_plans (
  code text primary key,
  name text not null,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  duration_days integer not null check (duration_days > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.billing_plans (code, name, amount_paise, currency, duration_days, active)
values
  ('pro_30d', 'ArthaDesk Pro (30 Days)', 14900, 'INR', 30, true),
  ('pro_365d', 'ArthaDesk Pro (1 Year)', 99900, 'INR', 365, true)
on conflict (code) do update
  set
    name = excluded.name,
    amount_paise = excluded.amount_paise,
    currency = excluded.currency,
    duration_days = excluded.duration_days,
    active = excluded.active;

grant select on table public.billing_plans to anon, authenticated;
alter table public.billing_plans enable row level security;

drop policy if exists "Public can view active billing plans" on public.billing_plans;
create policy "Public can view active billing plans"
  on public.billing_plans
  for select
  to anon, authenticated
  using (active = true);

-- ----------------------------------------------------------------------------
-- 2. Payment Orders (Read-Only for Owner; Written Exclusively by Server)
-- ----------------------------------------------------------------------------
create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null references public.billing_plans(code),
  gateway_order_id text not null unique,
  gateway_payment_id text unique,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'created' check (status in ('created', 'paid', 'failed', 'refunded')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists payment_orders_user_created_idx
  on public.payment_orders (user_id, created_at desc);

grant select on table public.payment_orders to authenticated;
revoke insert, update, delete on table public.payment_orders from anon, authenticated;
alter table public.payment_orders enable row level security;

drop policy if exists "Users can view their own payment orders" on public.payment_orders;
create policy "Users can view their own payment orders"
  on public.payment_orders
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Billing Webhook Events (Service-Role Replay Protection Only)
-- ----------------------------------------------------------------------------
create table if not exists public.billing_webhook_events (
  event_id text primary key,
  event_type text not null,
  payload_hash text not null,
  received_at timestamptz not null default now()
);

revoke all on table public.billing_webhook_events from public, anon, authenticated;
alter table public.billing_webhook_events enable row level security;
-- Zero client policies: accessible exclusively via service_role.

-- ----------------------------------------------------------------------------
-- 4. User Entitlements (Active Prepaid Pass Window per User)
-- ----------------------------------------------------------------------------
create table if not exists public.user_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_code text not null references public.billing_plans(code),
  pro_until timestamptz not null,
  updated_at timestamptz not null default now()
);

grant select on table public.user_entitlements to authenticated;
revoke insert, update, delete on table public.user_entitlements from anon, authenticated;
alter table public.user_entitlements enable row level security;

drop policy if exists "Users can view their own entitlements" on public.user_entitlements;
create policy "Users can view their own entitlements"
  on public.user_entitlements
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 5. Atomic Order Fulfillment RPC (Idempotent + Concurrency-Safe Row Lock)
-- ----------------------------------------------------------------------------
create or replace function public.fulfill_payment_order(
  p_gateway_order_id text,
  p_gateway_payment_id text
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_duration_days integer;
  v_existing_until timestamptz;
  v_next_until timestamptz;
begin
  if p_gateway_order_id is null or length(trim(p_gateway_order_id)) = 0 then
    raise exception 'Missing gateway order id';
  end if;

  select *
    into v_order
    from public.payment_orders
   where gateway_order_id = trim(p_gateway_order_id)
   for update;

  if not found then
    raise exception 'Payment order not found: %', p_gateway_order_id;
  end if;

  if v_order.status = 'refunded' then
    return null;
  end if;

  select ue.pro_until
    into v_existing_until
    from public.user_entitlements ue
   where ue.user_id = v_order.user_id
   for update;

  if v_order.status = 'paid' then
    -- Idempotent repeat verification / webhook replay: do not double-extend
    return v_existing_until;
  end if;

  select bp.duration_days
    into v_duration_days
    from public.billing_plans bp
   where bp.code = v_order.plan_code;

  if not found or v_duration_days is null or v_duration_days <= 0 then
    raise exception 'Billing plan missing or invalid for order: %', v_order.plan_code;
  end if;

  update public.payment_orders
     set
       status = 'paid',
       paid_at = coalesce(paid_at, now()),
       gateway_payment_id = coalesce(
         nullif(trim(p_gateway_payment_id), ''),
         gateway_payment_id
       )
   where id = v_order.id;

  v_next_until := greatest(coalesce(v_existing_until, now()), now())
                  + make_interval(days => v_duration_days);

  insert into public.user_entitlements (user_id, plan_code, pro_until, updated_at)
  values (v_order.user_id, v_order.plan_code, v_next_until, now())
  on conflict (user_id) do update
    set
      plan_code = excluded.plan_code,
      pro_until = greatest(public.user_entitlements.pro_until, now())
                  + make_interval(days => v_duration_days),
      updated_at = now()
  returning pro_until into v_next_until;

  return v_next_until;
end;
$$;

revoke all on function public.fulfill_payment_order(text, text) from public, anon, authenticated;
grant execute on function public.fulfill_payment_order(text, text) to service_role;
