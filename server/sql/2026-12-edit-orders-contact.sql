-- Edit orders after booking, coordinator per chosen ministries, contact page and missing-tool requests.
-- Safe to run more than once.

-- 1) Coordinators can be responsible for several ministries (empty = just the main one).
alter table public.users add column if not exists coordinator_groups text[];

-- 2) Hide an A/V servant from the public contact list.
alter table public.users add column if not exists contact_hidden boolean not null default false;
update public.users set contact_hidden = true where full_name like 'بيشوى خالد%';

-- 3) «طلب وسيلة مش موجودة» from servants.
create table if not exists public.tool_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid references public.users(id),
  name text not null,
  notes text,
  photo_path text,
  status text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now()
);
alter table public.tool_requests enable row level security;

-- 4) Atomic edit of the items of a request (add / remove / change quantity) with the same
--    availability rule as create_request: the request itself is excluded, 30-minute buffer,
--    only approved/prepared requests hold stock.
create or replace function public.edit_request_items(p_request_id uuid, p_items jsonb, p_check boolean default true)
returns jsonb
language plpgsql
as $$
declare
  r record;
  e record;
  it record;
  reserved int;
  conflicts jsonb := '[]'::jsonb;
begin
  select * into r from public.requests where id = p_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'error', 'empty');
  end if;

  -- lock the items in a stable order so two edits cannot deadlock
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
         and rq.start_time < r.end_time + interval '30 minutes'
         and rq.end_time + interval '30 minutes' > r.start_time;
      -- an item already on this request may stay even if it was deactivated since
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

  return jsonb_build_object('ok', true);
end;
$$;
