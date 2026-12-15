-- Phone-number sign-in (email optional) and shared ministry accounts.
-- Safe to run more than once. Already applied to the live project.

-- 1) Email becomes optional: people register and sign in with their mobile number.
alter table users alter column gmail drop not null;

-- 2) Ministry accounts: several grade groups can bill to one coordinator's account.
--    account_name empty = the grade group is its own account.
alter table gradegroup add column if not exists account_name text;

-- Friday primary: 1st–6th primary all appear in the «ابتدائي يوم الجمعة» coordinator's account.
insert into gradegroup (name)
select 'ابتدائي يوم الجمعة'
where not exists (select 1 from gradegroup where name = 'ابتدائي يوم الجمعة');

update gradegroup
set account_name = 'ابتدائي يوم الجمعة'
where name in ('اول وتاني', 'تلاتة ورابعة', 'خامسة وسادسة');

-- 3) Nursery (حضانة) as its own grade group / account.
insert into gradegroup (name)
select 'حضانة'
where not exists (select 1 from gradegroup where name = 'حضانة');

-- 4) Ministries listed from youngest to oldest everywhere (new ones without an order go last).
alter table gradegroup add column if not exists sort_order integer;
update gradegroup g set sort_order = v.o from (values
  ('حضانة', 10), ('اول وتاني', 20), ('تلاتة ورابعة', 30), ('خامسة وسادسة', 40), ('ابتدائي يوم الجمعة', 45),
  ('إعدادي', 50), ('ثانوي', 60), ('شباب', 70), ('شمامسة', 80), ('مسنين', 90)
) as v(n, o) where g.name = v.n;
