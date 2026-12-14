-- 30-minute return buffer between bookings of the same item.
-- A booking from 07:00 to 08:00 keeps the item locked until 08:30, so it can come back and be
-- checked before the next pick-up. Two bookings of the same unit now need at least 30 minutes
-- between one's return and the next one's pick-up.
--
-- Rewrites only the overlap conditions inside the existing database functions
-- (create_request, both versions, and change_request_status); the rest of each function is kept
-- exactly as it is. Safe to run more than once.

do $$
declare
  f record;
  def text;
  new_def text;
begin
  for f in
    select p.oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('create_request', 'change_request_status')
  loop
    def := pg_get_functiondef(f.oid);
    if position('interval ''30 minutes''' in def) > 0 then
      continue; -- already has the buffer
    end if;
    new_def := def;
    new_def := regexp_replace(new_def, 'r\.start_time\s*<\s*p_end_time', 'r.start_time < p_end_time + interval ''30 minutes''', 'g');
    new_def := regexp_replace(new_def, 'r\.end_time\s*>\s*p_start_time', 'r.end_time + interval ''30 minutes'' > p_start_time', 'g');
    new_def := regexp_replace(new_def, 'r\.start_time\s*<\s*v_request\.end_time', 'r.start_time < v_request.end_time + interval ''30 minutes''', 'g');
    new_def := regexp_replace(new_def, 'r\.end_time\s*>\s*v_request\.start_time', 'r.end_time + interval ''30 minutes'' > v_request.start_time', 'g');
    if new_def = def then
      raise exception 'Could not find the overlap check in function %', f.oid::regprocedure;
    end if;
    execute new_def;
  end loop;
end $$;
