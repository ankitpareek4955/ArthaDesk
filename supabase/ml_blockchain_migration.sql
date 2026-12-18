-- ============================================================================
-- ArthaDesk — Behavioral ML Logs & Zero-PII Blockchain Proof Migration
-- Run this standalone migration in Supabase SQL Editor.
-- Safe & non-breaking: does NOT alter existing broker_accounts, ledger_entries,
-- or bot_strategies tables.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Anchored On-Chain Trade Proofs (Public-Verify Metadata + Merkle Root)
-- ----------------------------------------------------------------------------
create table if not exists public.trade_proofs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  period_label text not null,
  trade_count integer not null check (trade_count > 0),
  net_pnl numeric(14,2) not null default 0,
  merkle_root text not null,
  batch_id_hex text not null unique,
  tx_hash text not null,
  chain_id integer not null default 80002,
  contract_address text not null,
  schema_version integer not null default 1,
  anchored_at timestamptz not null default now()
);

create index if not exists trade_proofs_user_anchored_idx
  on public.trade_proofs (user_id, anchored_at desc);

-- ----------------------------------------------------------------------------
-- 2. Private Canonical Proof Snapshots (DPDP-Erasable Off-Chain Payload)
-- ----------------------------------------------------------------------------
create table if not exists public.trade_proof_snapshots (
  proof_id uuid primary key references public.trade_proofs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  salt text not null,
  canonical_trades jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists trade_proof_snapshots_user_created_idx
  on public.trade_proof_snapshots (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. Post-Trade Behavioral ML Risk Audit Logs
-- ----------------------------------------------------------------------------
create table if not exists public.ml_risk_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tilt_probability numeric(5,4) not null check (tilt_probability >= 0 and tilt_probability <= 1),
  risk_level text not null check (risk_level in ('Low', 'Moderate', 'High')),
  auto_mistake_tag text not null,
  model_version text not null,
  features jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ml_risk_logs_user_created_idx
  on public.ml_risk_logs (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4. Privileges & Strict Owner-Only Row Level Security (RLS)
-- ----------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.trade_proofs to authenticated;
grant select, insert, update, delete on table public.trade_proof_snapshots to authenticated;
grant select, insert, update, delete on table public.ml_risk_logs to authenticated;

alter table public.trade_proofs enable row level security;
alter table public.trade_proof_snapshots enable row level security;
alter table public.ml_risk_logs enable row level security;

-- trade_proofs policies
drop policy if exists "Users can view their own trade proofs" on public.trade_proofs;
create policy "Users can view their own trade proofs"
  on public.trade_proofs
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own trade proofs" on public.trade_proofs;
create policy "Users can insert their own trade proofs"
  on public.trade_proofs
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own trade proofs" on public.trade_proofs;
create policy "Users can update their own trade proofs"
  on public.trade_proofs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own trade proofs" on public.trade_proofs;
create policy "Users can delete their own trade proofs"
  on public.trade_proofs
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- trade_proof_snapshots policies (includes DELETE for DPDP erasure requests)
drop policy if exists "Users can view their own trade proof snapshots" on public.trade_proof_snapshots;
create policy "Users can view their own trade proof snapshots"
  on public.trade_proof_snapshots
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own trade proof snapshots" on public.trade_proof_snapshots;
create policy "Users can insert their own trade proof snapshots"
  on public.trade_proof_snapshots
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own trade proof snapshots" on public.trade_proof_snapshots;
create policy "Users can update their own trade proof snapshots"
  on public.trade_proof_snapshots
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own trade proof snapshots" on public.trade_proof_snapshots;
create policy "Users can delete their own trade proof snapshots"
  on public.trade_proof_snapshots
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- ml_risk_logs policies
drop policy if exists "Users can view their own ML risk logs" on public.ml_risk_logs;
create policy "Users can view their own ML risk logs"
  on public.ml_risk_logs
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own ML risk logs" on public.ml_risk_logs;
create policy "Users can insert their own ML risk logs"
  on public.ml_risk_logs
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own ML risk logs" on public.ml_risk_logs;
create policy "Users can update their own ML risk logs"
  on public.ml_risk_logs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own ML risk logs" on public.ml_risk_logs;
create policy "Users can delete their own ML risk logs"
  on public.ml_risk_logs
  for delete
  to authenticated
  using (auth.uid() = user_id);
