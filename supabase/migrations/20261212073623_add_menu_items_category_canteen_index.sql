-- Add non-partial composite index covering menu_items_category_canteen_fkey (and category_id queries)
create index if not exists menu_items_category_canteen_idx
  on public.menu_items (category_id, canteen_id);

drop index if exists public.menu_items_category_id_idx;
