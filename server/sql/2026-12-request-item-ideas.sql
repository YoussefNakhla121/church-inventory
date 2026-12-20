-- «فكرة / فكرتين»: how many billing units (ideas) an A/V servant charges for one item line.
-- Empty = the normal rule (hourly price x billable hours). Safe to run more than once.
alter table public.request_items add column if not exists ideas smallint check (ideas is null or (ideas between 1 and 20));
