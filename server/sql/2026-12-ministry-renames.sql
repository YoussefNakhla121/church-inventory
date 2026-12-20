-- Two ministries renamed (nobody was signed up under the old names yet).
-- Safe to run more than once.
update public.gradegroup set name = 'خدمة يوم الاثنين' where name = 'خدمة يوم الاتنين';
update public.gradegroup set name = 'كورال ناظر الإله' where name = 'كورال العائلة المقدسة';
-- in case anything already points at the old names
update public.users set gradegroup = 'خدمة يوم الاثنين' where gradegroup = 'خدمة يوم الاتنين';
update public.users set gradegroup = 'كورال ناظر الإله' where gradegroup = 'كورال العائلة المقدسة';
update public.users set gradegroups = array_replace(array_replace(gradegroups, 'خدمة يوم الاتنين', 'خدمة يوم الاثنين'), 'كورال العائلة المقدسة', 'كورال ناظر الإله');
update public.requests set gradegroup = 'خدمة يوم الاثنين' where gradegroup = 'خدمة يوم الاتنين';
update public.requests set gradegroup = 'كورال ناظر الإله' where gradegroup = 'كورال العائلة المقدسة';
update public.ministry_payments set account = 'خدمة يوم الاثنين' where account = 'خدمة يوم الاتنين';
update public.ministry_payments set account = 'كورال ناظر الإله' where account = 'كورال العائلة المقدسة';
update public.gradegroup set account_name = 'خدمة يوم الاثنين' where account_name = 'خدمة يوم الاتنين';
update public.gradegroup set account_name = 'كورال ناظر الإله' where account_name = 'كورال العائلة المقدسة';
