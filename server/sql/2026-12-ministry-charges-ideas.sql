alter table public.ministry_charges add column if not exists ideas integer not null default 1 check (ideas between 1 and 99);
