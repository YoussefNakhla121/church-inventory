-- P0 atomicity migration:
--   1. public._billable_hours      – shared hourly pricing rule (2-hour daily cap)
--   2. public.create_request_v2    – atomic stock check, insert, unit/total pricing, and lesson_ids
--   3. public.edit_request_items_v2 – atomic edit of items, window, account, ideas, lessons, and pricing
--   4. public.settle_ministry_payment – advisory-locked, atomic payment insert + FIFO reconciliation
--
-- Leaves existing create_request / edit_request_items intact so nothing breaks while rolling out.
-- Safe to run more than once.

-- 1) Shared pricing helper (matches server/src/utils/pricing.js)
create or replace function public._billable_hours(p_start timestamptz, p_end timestamptz)
returns integer
language plpgsql
immutable
as $$
declare
  v_sec numeric := greatest(0, extract(epoch from (p_end - p_start)));
  v_days integer;
begin
  if v_sec = 0 then
    return 0;
  end if;
  v_days := ceil(v_sec / 86400.0)::integer;
  if v_days > 1 then
    return 2 * v_days;
  end if;
  return least(ceil(v_sec / 3600.0)::integer, 2);
end;
$$;

-- 2) Atomic request creation with pricing & lesson_ids
create or replace function public.create_request_v2(
  p_requester_id uuid,
  p_start_time   timestamptz,
  p_end_time     timestamptz,
  p_notes        text default null,
  p_items        jsonb default '[]'::jsonb,
  p_gradegroup   text default null
)
returns jsonb
language plpgsql
as $$
declare
  e record;
  it record;
  v_reserved int;
  v_hours int;
  v_conflicts jsonb := '[]'::jsonb;
  v_req_id uuid;
  v_unit numeric(12,2);
  v_total numeric(12,2) := 0;
  v_lesson_ids uuid[];
  v_bad_lesson boolean;
  v_seen uuid[] := '{}'::uuid[];
begin
  if p_end_time <= p_start_time then
    return jsonb_build_object('success', false, 'error', 'end_time must be after start_time');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('success', false, 'error', 'items must be a non-empty array');
  end if;

  -- Lock requested items in deterministic order to avoid deadlocks.
  perform 1
    from public.items
   where id in (select (x->>'item_id')::uuid from jsonb_array_elements(p_items) x)
   order by id
   for update;

  for e in
    select
      (x->>'item_id')::uuid as item_id,
      (x->>'quantity_requested')::int as qty,
      case
        when x ? 'lesson_ids' and jsonb_typeof(x->'lesson_ids') = 'array'
          then array(select (l)::uuid from jsonb_array_elements_text(x->'lesson_ids') l)
        else null
      end as lesson_ids
    from jsonb_array_elements(p_items) x
  loop
    if e.item_id is null or e.qty is null or e.qty < 1 then
      return jsonb_build_object('success', false, 'error', 'Each item must have item_id and quantity_requested >= 1');
    end if;
    if e.item_id = any(v_seen) then
      return jsonb_build_object('success', false, 'error', 'Duplicate item in request');
    end if;
    v_seen := array_append(v_seen, e.item_id);

    if e.lesson_ids is not null and array_length(e.lesson_ids, 1) > 0 then
      select exists (
        select 1 from unnest(e.lesson_ids) lid
        where not exists (
          select 1 from public.item_lessons il where il.id = lid and il.item_id = e.item_id
        )
      ) into v_bad_lesson;
      if v_bad_lesson then
        return jsonb_build_object('success', false, 'code', 'invalid_lesson', 'error', 'Invalid lesson for this item');
      end if;
    end if;

    select i.id, i.name, i.total_quantity, i.is_active, coalesce(i.price, 0) as price
      into it
      from public.items i
     where i.id = e.item_id;

    if not found or it.is_active is not true then
      v_conflicts := v_conflicts || jsonb_build_object(
        'item_id', e.item_id,
        'item_name', coalesce(it.name, '?'),
        'requested', e.qty,
        'total_quantity', coalesce(it.total_quantity, 0),
        'available_in_window', 0
      );
      continue;
    end if;

    select coalesce(sum(ri.quantity_requested), 0)
      into v_reserved
      from public.request_items ri
      join public.requests r on r.id = ri.request_id
     where ri.item_id = e.item_id
       and r.status in ('approved', 'prepared')
       and r.start_time < p_end_time + interval '30 minutes'
       and r.end_time + interval '30 minutes' > p_start_time;

    if v_reserved + e.qty > it.total_quantity then
      v_conflicts := v_conflicts || jsonb_build_object(
        'item_id', it.id,
        'item_name', it.name,
        'requested', e.qty,
        'total_quantity', it.total_quantity,
        'available_in_window', greatest(it.total_quantity - v_reserved, 0)
      );
    end if;
  end loop;

  if jsonb_array_length(v_conflicts) > 0 then
    insert into public.requests (
      requester_id, start_time, end_time, notes, gradegroup,
      status, rejection_reason, rejection_detail
    )
    values (
      p_requester_id, p_start_time, p_end_time, p_notes, p_gradegroup,
      'rejected', 'Some items are unavailable', jsonb_build_object('conflicts', v_conflicts)
    );
    return jsonb_build_object('success', false, 'conflicts', v_conflicts);
  end if;

  v_hours := public._billable_hours(p_start_time, p_end_time);

  insert into public.requests (
    requester_id, start_time, end_time, notes, gradegroup, status, total_price
  )
  values (
    p_requester_id, p_start_time, p_end_time, p_notes, p_gradegroup, 'approved', 0
  )
  returning id into v_req_id;

  for e in
    select
      (x->>'item_id')::uuid as item_id,
      (x->>'quantity_requested')::int as qty,
      case
        when x ? 'lesson_ids' and jsonb_typeof(x->'lesson_ids') = 'array'
          then array(select (l)::uuid from jsonb_array_elements_text(x->'lesson_ids') l)
        else null
      end as lesson_ids
    from jsonb_array_elements(p_items) x
  loop
    select coalesce(i.price, 0) into v_unit from public.items i where i.id = e.item_id;
    v_unit := round(v_unit * v_hours, 2);
    v_total := v_total + (v_unit * e.qty);
    v_lesson_ids := case when e.lesson_ids is not null and array_length(e.lesson_ids, 1) > 0 then e.lesson_ids else '{}'::uuid[] end;

    insert into public.request_items (request_id, item_id, quantity_requested, unit_price, lesson_ids)
    values (v_req_id, e.item_id, e.qty, v_unit, v_lesson_ids);
  end loop;

  update public.requests
     set total_price = round(v_total, 2)
   where id = v_req_id;

  return jsonb_build_object('success', true, 'request_id', v_req_id);
end;
$$;

-- 3) Atomic request edit with items, window, gradegroup, ideas, lessons, and pricing
create or replace function public.edit_request_items_v2(
  p_request_id uuid,
  p_items      jsonb default null,
  p_check      boolean default true,
  p_start      timestamptz default null,
  p_end        timestamptz default null,
  p_gradegroup text default null
)
returns jsonb
language plpgsql
as $$
declare
  r record;
  e record;
  it record;
  cur record;
  v_reserved int;
  v_start timestamptz;
  v_end timestamptz;
  v_time_changed boolean;
  v_hours int;
  v_conflicts jsonb := '[]'::jsonb;
  v_fresh numeric(12,2);
  v_unit numeric(12,2);
  v_total numeric(12,2) := 0;
  v_seen uuid[] := '{}'::uuid[];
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
  v_time_changed := (v_start <> r.start_time) or (v_end <> r.end_time);

  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      return jsonb_build_object('ok', false, 'error', 'empty');
    end if;

    perform 1
      from public.items
     where id in (select (x->>'item_id')::uuid from jsonb_array_elements(p_items) x)
     order by id
     for update;

    if p_check and r.status in ('approved', 'prepared') then
      for e in
        select (x->>'item_id')::uuid as item_id, (x->>'quantity')::int as qty
          from jsonb_array_elements(p_items) x
      loop
        if e.item_id = any(v_seen) then
          return jsonb_build_object('ok', false, 'error', 'duplicate');
        end if;
        v_seen := array_append(v_seen, e.item_id);

        select i.id, i.name, i.total_quantity, i.is_active into it from public.items i where i.id = e.item_id;
        if not found then
          v_conflicts := v_conflicts || jsonb_build_object(
            'item_id', e.item_id, 'item_name', '?', 'requested', e.qty,
            'total_quantity', 0, 'available_in_window', 0
          );
          continue;
        end if;

        select coalesce(sum(ri.quantity_requested), 0)
          into v_reserved
          from public.request_items ri
          join public.requests rq on rq.id = ri.request_id
         where ri.item_id = e.item_id
           and rq.id <> p_request_id
           and rq.status in ('approved', 'prepared')
           and rq.start_time < v_end + interval '30 minutes'
           and rq.end_time + interval '30 minutes' > v_start;

        if (it.total_quantity - v_reserved) < e.qty
           or (it.is_active is not true and not exists (
             select 1 from public.request_items z where z.request_id = p_request_id and z.item_id = e.item_id
           )) then
          v_conflicts := v_conflicts || jsonb_build_object(
            'item_id', it.id, 'item_name', it.name, 'requested', e.qty,
            'total_quantity', it.total_quantity,
            'available_in_window', greatest(it.total_quantity - v_reserved, 0)
          );
        end if;
      end loop;

      if jsonb_array_length(v_conflicts) > 0 then
        return jsonb_build_object('ok', false, 'error', 'conflict', 'conflicts', v_conflicts);
      end if;
    end if;

    v_hours := public._billable_hours(v_start, v_end);

    delete from public.request_items
     where request_id = p_request_id
       and item_id not in (select (x->>'item_id')::uuid from jsonb_array_elements(p_items) x);

    for e in
      select
        (x->>'item_id')::uuid as item_id,
        (x->>'quantity')::int as qty,
        case when x ? 'ideas' and x->>'ideas' is not null then (x->>'ideas')::int else null end as ideas,
        case
          when x ? 'lesson_ids' and jsonb_typeof(x->'lesson_ids') = 'array'
            then array(select (l)::uuid from jsonb_array_elements_text(x->'lesson_ids') l)
          else null
        end as lesson_ids
      from jsonb_array_elements(p_items) x
    loop
      select ri.id, ri.unit_price, ri.ideas, coalesce(i.price, 0) as item_price
        into cur
        from public.request_items ri
        join public.items i on i.id = ri.item_id
       where ri.request_id = p_request_id and ri.item_id = e.item_id;

      if found then
        v_fresh := round(cur.item_price * coalesce(e.ideas, cur.ideas, v_hours), 2);
        if e.ideas is not null or cur.unit_price is null or (v_time_changed and cur.ideas is null) then
          v_unit := v_fresh;
        else
          v_unit := cur.unit_price;
        end if;

        update public.request_items
           set quantity_requested = e.qty,
               unit_price = v_unit,
               ideas = coalesce(e.ideas, ideas),
               lesson_ids = coalesce(e.lesson_ids, lesson_ids)
         where id = cur.id;
      else
        select coalesce(i.price, 0) into v_fresh from public.items i where i.id = e.item_id;
        v_unit := round(coalesce(v_fresh, 0) * coalesce(e.ideas, v_hours), 2);

        insert into public.request_items (request_id, item_id, quantity_requested, unit_price, ideas, lesson_ids)
        values (p_request_id, e.item_id, e.qty, v_unit, e.ideas, coalesce(e.lesson_ids, '{}'::uuid[]));
      end if;

      v_total := v_total + (v_unit * e.qty);
    end loop;

    update public.requests
       set start_time = v_start,
           end_time = v_end,
           gradegroup = coalesce(p_gradegroup, gradegroup),
           total_price = round(v_total, 2)
     where id = p_request_id;
  else
    update public.requests
       set start_time = v_start,
           end_time = v_end,
           gradegroup = coalesce(p_gradegroup, gradegroup)
     where id = p_request_id;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- 4) Advisory-locked atomic payment settlement with FIFO paid reconciliation
create or replace function public.settle_ministry_payment(
  p_account     text,
  p_amount      numeric default null,
  p_paid_on     date default null,
  p_note        text default null,
  p_recorded_by uuid default null
)
returns jsonb
language plpgsql
as $$
declare
  v_paid_on date := coalesce(p_paid_on, (now() at time zone 'Africa/Cairo')::date);
  v_req_total numeric(12,2) := 0;
  v_charge_total numeric(12,2) := 0;
  v_paid_total numeric(12,2) := 0;
  v_due numeric(12,2);
  v_amount numeric(12,2);
  v_left numeric(12,2);
  v_left_after numeric(12,2);
  v_stop_before boolean := false;
  v_stop_after boolean := false;
  v_req record;
  v_covered_before uuid[] := '{}'::uuid[];
  v_covered_after uuid[] := '{}'::uuid[];
  v_newly_covered uuid[] := '{}'::uuid[];
  v_payment record;
begin
  if p_account is null or btrim(p_account) = '' then
    return jsonb_build_object('ok', false, 'error', 'ministry_required');
  end if;

  -- Serialize concurrent settlements for the same ministry account.
  perform pg_advisory_xact_lock(hashtext('settle:' || btrim(p_account)));

  select coalesce(sum(coalesce(r.total_price, 0)), 0)
    into v_req_total
    from public.requests r
    join public.users u on u.id = r.requester_id
    left join public.gradegroup g on g.name = coalesce(r.gradegroup, u.gradegroup)
   where r.status in ('approved', 'prepared', 'completed')
     and coalesce(nullif(btrim(g.account_name), ''), btrim(coalesce(r.gradegroup, u.gradegroup))) = btrim(p_account);

  select coalesce(sum(c.unit_price * c.quantity * coalesce(c.ideas, 1)), 0)
    into v_charge_total
    from public.ministry_charges c
   where btrim(c.account) = btrim(p_account);

  select coalesce(sum(coalesce(p.amount, 0)), 0)
    into v_paid_total
    from public.ministry_payments p
   where btrim(p.account) = btrim(p_account);

  v_due := round((v_req_total + v_charge_total) - v_paid_total, 2);
  if v_due <= 0 then
    return jsonb_build_object('ok', false, 'error', 'nothing_due', 'due', 0);
  end if;

  v_amount := case when p_amount is null then v_due else round(p_amount, 2) end;
  if v_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount', 'due', v_due);
  end if;
  if v_amount > v_due + 0.001 then
    return jsonb_build_object('ok', false, 'error', 'amount_too_high', 'due', v_due);
  end if;

  -- Determine FIFO request coverage before and after this payment (stops at first uncovered request).
  v_left := v_paid_total;
  v_left_after := v_paid_total + v_amount;

  for v_req in
    select r.id, coalesce(r.total_price, 0) as total_price, r.paid
      from public.requests r
      join public.users u on u.id = r.requester_id
      left join public.gradegroup g on g.name = coalesce(r.gradegroup, u.gradegroup)
     where r.status in ('approved', 'prepared', 'completed')
       and coalesce(nullif(btrim(g.account_name), ''), btrim(coalesce(r.gradegroup, u.gradegroup))) = btrim(p_account)
     order by r.start_time asc, r.id asc
  loop
    if not v_stop_before then
      if v_req.total_price = 0 or v_req.total_price <= v_left + 0.000000001 then
        v_covered_before := array_append(v_covered_before, v_req.id);
        v_left := v_left - v_req.total_price;
      else
        v_stop_before := true;
      end if;
    end if;

    if not v_stop_after then
      if v_req.total_price = 0 or v_req.total_price <= v_left_after + 0.000000001 then
        v_covered_after := array_append(v_covered_after, v_req.id);
        v_left_after := v_left_after - v_req.total_price;
        if not (v_req.id = any(v_covered_before)) then
          v_newly_covered := array_append(v_newly_covered, v_req.id);
        end if;
      else
        v_stop_after := true;
      end if;
    end if;
  end loop;

  insert into public.ministry_payments (account, amount, paid_on, note, request_ids, recorded_by)
  values (btrim(p_account), v_amount, v_paid_on, nullif(btrim(coalesce(p_note, '')), ''), v_newly_covered, p_recorded_by)
  returning id, account, amount, paid_on into v_payment;

  if array_length(v_covered_after, 1) > 0 then
    update public.requests
       set paid = true, paid_at = now()
     where id = any(v_covered_after) and paid is distinct from true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'settled', coalesce(array_length(v_newly_covered, 1), 0),
    'amount', v_amount,
    'remaining', round(v_due - v_amount, 2),
    'payment', jsonb_build_object(
      'id', v_payment.id,
      'account', v_payment.account,
      'amount', v_payment.amount,
      'paid_on', v_payment.paid_on
    )
  );
end;
$$;
