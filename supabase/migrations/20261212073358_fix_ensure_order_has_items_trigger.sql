create or replace function private.ensure_order_has_items()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_order_id uuid;
begin
  if tg_table_name = 'orders' then
    v_order_id := new.id;
  else
    v_order_id := old.order_id;
  end if;

  if exists (select 1 from public.orders where id = v_order_id) then
    if not exists (select 1 from public.order_items where order_id = v_order_id) then
      raise exception 'Order % must contain at least one food item', v_order_id
        using errcode = '23514';
    end if;
  end if;

  return null;
end;
$$;
