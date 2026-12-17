-- Which lesson(s) of an item (felt board, magnetic board, magic lantern) a request is for.
alter table public.request_items add column if not exists lesson_ids uuid[] not null default '{}';
