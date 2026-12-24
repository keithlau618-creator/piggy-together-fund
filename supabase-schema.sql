-- Run this in Supabase SQL Editor for the shared ledger table.
create table if not exists public.shared_fund_state (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.shared_fund_state enable row level security;

drop policy if exists "shared ledger owner access" on public.shared_fund_state;
create policy "shared ledger owner access"
  on public.shared_fund_state
  for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Enable Realtime for this table in Supabase Dashboard → Database → Publications,
-- or run the command below once if the table is not already in the publication:
-- alter publication supabase_realtime add table public.shared_fund_state;
