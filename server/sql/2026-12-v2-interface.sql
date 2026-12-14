-- v2 interface – database additions
-- Run ONCE in Supabase (the same project the site already uses): SQL Editor → New query → paste → Run.
--
-- Only ADDS optional columns, so the current site keeps working exactly as before.
-- Nothing is renamed, dropped or rewritten. Safe to run more than once.

-- ── users ───────────────────────────────────────────────────────────────
-- أنكل (0) / ميس (1), shown before the name
alter table users add column if not exists title smallint check (title in (0, 1));
-- أمين خدمة: a requester who also sees prices and the ministry account of their grade group
alter table users add column if not exists is_coordinator boolean not null default false;

-- ── items ───────────────────────────────────────────────────────────────
-- English name typed by hand (when empty the site makes one automatically)
alter table items add column if not exists name_en text;
-- photos after the first two (photo_url, photo_url_2 stay as they are)
alter table items add column if not exists more_photos text[] not null default '{}';

-- ── requests ────────────────────────────────────────────────────────────
-- ministry accounts: has this request been paid for?
alter table requests add column if not exists paid boolean not null default false;
alter table requests add column if not exists paid_at timestamptz;

create index if not exists requests_paid_status on requests (paid, status);
create index if not exists users_is_coordinator on users (is_coordinator) where is_coordinator;
