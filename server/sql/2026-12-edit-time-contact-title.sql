-- Change the day / time of a request when editing it, and a custom title under a name on the contact page.
-- Safe to run more than once.

-- 1) Title shown under a servant's name on «اتصل بنا» (empty = «خادم وسائل الإيضاح»).
alter table public.users add column if not exists contact_title text;
update public.users set contact_title = 'أمين خدمة وسائل الإيضاح' where id = '22e1d7c5-9224-43bc-b3bf-c4521c8985dd';

-- 2) edit_request_items can now also move the request to a new window. The availability check
--    uses the NEW window, excludes the request itself and keeps the 30-minute buffer.
drop function if exists public.edit_request_items(uuid, jsonb, boolean);
create or replace function public.edit_request_items(
  p_request_id uuid, p_items jsonb, p_check boolean default true,
  p_start timestamptz default null, p_end timestamptz default null)
returns jsonb
language plpgsql
as $$
declare
  r record;
  e record;
  it record;
  reserved int;
  v_start timestamptz;
  v_end timestamptz;
  conflicts jsonb := '[]'::jsonb;
begin
  select * into r from public.requests where id = p_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  v_start := coalesce(p_start, r.start_time);
  v_end := coalesce(p_end, r.end_time);
  if v_end <= v_start then
    return jsonb_build_object('ok', false, 'error', 'bad_window');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  perform 1 from public.items
   where id in (select (x->>'item_id')::uuid from jsonb_array_elements(p_items) x)
   order by id for update;

  if p_check and r.status in ('approved', 'prepared') then
    for e in select (x->>'item_id')::uuid as item_id, (x->>'quantity')::int as qty
               from jsonb_array_elements(p_items) x loop
      select i.id, i.name, i.total_quantity, i.is_active into it from public.items i where i.id = e.item_id;
      if not found then
        conflicts := conflicts || jsonb_build_object('item_id', e.item_id, 'item_name', '?', 'requested', e.qty,
                                                    'total_quantity', 0, 'available_in_window', 0);
        continue;
      end if;
      select coalesce(sum(ri.quantity_requested), 0) into reserved
        from public.request_items ri
        join public.requests rq on rq.id = ri.request_id
       where ri.item_id = e.item_id
         and rq.id <> p_request_id
         and rq.status in ('approved', 'prepared')
         and rq.start_time < v_end + interval '30 minutes'
         and rq.end_time + interval '30 minutes' > v_start;
      if (it.total_quantity - reserved) < e.qty
         or (it.is_active is not true and not exists (select 1 from public.request_items z where z.request_id = p_request_id and z.item_id = e.item_id)) then
        conflicts := conflicts || jsonb_build_object('item_id', it.id, 'item_name', it.name, 'requested', e.qty,
                                                    'total_quantity', it.total_quantity,
                                                    'available_in_window', greatest(it.total_quantity - reserved, 0));
      end if;
    end loop;
    if jsonb_array_length(conflicts) > 0 then
      return jsonb_build_object('ok', false, 'error', 'conflict', 'conflicts', conflicts);
    end if;
  end if;

  delete from public.request_items
   where request_id = p_request_id
     and item_id not in (select (x->>'item_id')::uuid from jsonb_array_elements(p_items) x);

  for e in select (x->>'item_id')::uuid as item_id, (x->>'quantity')::int as qty
             from jsonb_array_elements(p_items) x loop
    update public.request_items set quantity_requested = e.qty
     where request_id = p_request_id and item_id = e.item_id;
    if not found then
      insert into public.request_items (request_id, item_id, quantity_requested) values (p_request_id, e.item_id, e.qty);
    end if;
  end loop;

  if p_start is not null or p_end is not null then
    update public.requests set start_time = v_start, end_time = v_end where id = p_request_id;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;
