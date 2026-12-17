-- More ministries, servants in several ministries, and the «ماسكات 2D» category.
-- Safe to run more than once.

-- 1) A servant can serve in more than one ministry (users.gradegroup stays the main one).
alter table public.users add column if not exists gradegroups text[] not null default '{}';
update public.users
   set gradegroups = array[gradegroup]
 where cardinality(gradegroups) = 0 and gradegroup is not null and gradegroup <> 'N/A';

-- 2) New ministries (listed after the existing ones in the sign-up form).
insert into public.gradegroup (name, sort_order)
select v.name, v.ord
  from (values ('خدمة يوم الاتنين', 100), ('خرجين', 110), ('كورال العائلة المقدسة', 120)) as v(name, ord)
 where not exists (select 1 from public.gradegroup g where g.name = v.name);

-- 3) Category renamed.
update public.items set category = 'ماسكات 2D' where category = 'ماسكات قماش';
