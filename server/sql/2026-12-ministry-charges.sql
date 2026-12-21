-- Manual items billed to a ministry account (things that are not in the website's catalogue).
-- They add to what the ministry owes, show in its account and in the statement Excel, never in the catalogue.
create table if not exists public.ministry_charges (
  id uuid primary key default gen_random_uuid(),
  account text not null,
  description text not null,
  unit_price numeric(10,2) not null check (unit_price >= 0),
  quantity integer not null default 1 check (quantity > 0),
  charged_on date not null default ((now() at time zone 'Africa/Cairo')::date),
  note text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ministry_charges_account on public.ministry_charges (account, charged_on desc);
alter table public.ministry_charges enable row level security;   -- only the server (service key) reads it
