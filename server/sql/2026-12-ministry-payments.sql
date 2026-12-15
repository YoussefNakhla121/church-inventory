-- Payments per ministry account (already applied to the live project). Safe to run more than once.
-- Every «تم السداد» records a payment here: which account, how much, which day, who recorded it,
-- and which requests it covered (so it can be undone). The ministry statement (Excel) is:
-- total rentals − total payments = amount due.

create table if not exists ministry_payments (
  id          uuid primary key default gen_random_uuid(),
  account     text not null,                      -- ministry account, e.g. «ابتدائي يوم الجمعة»
  amount      numeric(12,2) not null check (amount >= 0),
  paid_on     date not null default current_date,
  note        text,
  request_ids uuid[] not null default '{}',       -- requests this payment covered
  recorded_by uuid references users(id),
  created_at  timestamptz not null default now()
);
create index if not exists ministry_payments_account on ministry_payments (account, paid_on desc);
alter table ministry_payments enable row level security;   -- only the server (service key) reads it

-- Price per unit of each item in a request (price per hour × billable hours), shown in the statement.
alter table request_items add column if not exists unit_price numeric(12,2);

-- Fill it for existing requests from today's item prices.
update request_items ri
set unit_price = round(i.price * (
  case
    when ceil(extract(epoch from (r.end_time - r.start_time)) / 86400.0) > 1
      then 2 * ceil(extract(epoch from (r.end_time - r.start_time)) / 86400.0)
    else least(ceil(extract(epoch from (r.end_time - r.start_time)) / 3600.0), 2)
  end), 2)
from requests r, items i
where ri.request_id = r.id and ri.item_id = i.id and ri.unit_price is null;

-- Requests already marked paid before this table existed become one payment per account and day.
insert into ministry_payments (account, amount, paid_on, note, request_ids)
select coalesce(g.account_name, coalesce(r.gradegroup, u.gradegroup)) as account,
       sum(coalesce(r.total_price, 0)),
       (r.paid_at at time zone 'Africa/Cairo')::date,
       'سداد مسجّل قبل إضافة سجل المدفوعات',
       array_agg(r.id)
from requests r
join users u on u.id = r.requester_id
left join gradegroup g on g.name = coalesce(r.gradegroup, u.gradegroup)
where r.paid and r.paid_at is not null
  and not exists (select 1 from ministry_payments p where r.id = any (p.request_ids))
group by 1, 3;
