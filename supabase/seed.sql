-- Development-only sample data (kept separate from production migrations)
-- Idempotent seed script: safe to re-run in development environments.

do $$
declare
  v_college_id uuid := '11111111-1111-4111-8111-111111111111';
  v_canteen_id uuid := '22222222-2222-4222-8222-222222222222';
  v_cat_snacks uuid := '33333333-3333-4333-8333-333333333301';
  v_cat_meals uuid := '33333333-3333-4333-8333-333333333302';
  v_cat_beverages uuid := '33333333-3333-4333-8333-333333333303';
  v_cat_fast_food uuid := '33333333-3333-4333-8333-333333333304';
begin
  -- 1. Demo college
  insert into public.colleges (id, name, address, is_active)
  values (
    v_college_id,
    'National Institute of Campus Engineering (Demo)',
    'Academic Block Road, Bengaluru, Karnataka 560001',
    true
  )
  on conflict (name) do update
  set address = excluded.address,
      is_active = excluded.is_active
  returning id into v_college_id;

  -- 2. Demo canteen
  insert into public.canteens (id, college_id, name, is_active)
  values (
    v_canteen_id,
    v_college_id,
    'Main Campus Canteen',
    true
  )
  on conflict (college_id, name) do update
  set is_active = excluded.is_active
  returning id into v_canteen_id;

  -- 3. Default canteen settings (Asia/Kolkata)
  insert into public.canteen_settings (
    canteen_id,
    is_accepting_orders,
    ordering_start_time,
    ordering_end_time,
    pickup_start_time,
    pickup_end_time,
    max_orders_per_slot,
    slot_duration_minutes,
    timezone
  )
  values (
    v_canteen_id,
    true,
    '08:00:00',
    '17:00:00',
    '08:30:00',
    '17:30:00',
    30,
    15,
    'Asia/Kolkata'
  )
  on conflict (canteen_id) do update
  set is_accepting_orders = excluded.is_accepting_orders,
      ordering_start_time = excluded.ordering_start_time,
      ordering_end_time = excluded.ordering_end_time,
      pickup_start_time = excluded.pickup_start_time,
      pickup_end_time = excluded.pickup_end_time,
      max_orders_per_slot = excluded.max_orders_per_slot,
      slot_duration_minutes = excluded.slot_duration_minutes,
      timezone = excluded.timezone;

  -- 4. Categories
  insert into public.menu_categories (id, canteen_id, name, display_order, is_active)
  values
    (v_cat_snacks, v_canteen_id, 'Snacks', 1, true),
    (v_cat_meals, v_canteen_id, 'Meals', 2, true),
    (v_cat_beverages, v_canteen_id, 'Beverages', 3, true),
    (v_cat_fast_food, v_canteen_id, 'Fast Food', 4, true)
  on conflict (canteen_id, name) do update
  set display_order = excluded.display_order,
      is_active = excluded.is_active;

  select id into v_cat_snacks from public.menu_categories where canteen_id = v_canteen_id and name = 'Snacks';
  select id into v_cat_meals from public.menu_categories where canteen_id = v_canteen_id and name = 'Meals';
  select id into v_cat_beverages from public.menu_categories where canteen_id = v_canteen_id and name = 'Beverages';
  select id into v_cat_fast_food from public.menu_categories where canteen_id = v_canteen_id and name = 'Fast Food';

  -- 5. Sample menu items (12 Indian canteen staples with realistic INR prices)
  insert into public.menu_items (id, canteen_id, category_id, name, description, price, stock_quantity, is_available)
  values
    ('44444444-4444-4444-8444-444444444401', v_canteen_id, v_cat_snacks, 'Samosa (2 pcs)', 'Crispy aloo samosas served with mint & tamarind chutney', 30.00, 60, true),
    ('44444444-4444-4444-8444-444444444402', v_canteen_id, v_cat_snacks, 'Vada Pav', 'Mumbai-style spiced potato vada in soft pav with dry garlic chutney', 25.00, 50, true),
    ('44444444-4444-4444-8444-444444444403', v_canteen_id, v_cat_snacks, 'Bread Pakora', 'Stuffed paneer-potato bread fritter served hot', 35.00, 40, true),
    ('44444444-4444-4444-8444-444444444404', v_canteen_id, v_cat_meals, 'Masala Dosa', 'Crisp fermented rice crepe filled with spiced potato masala, sambar & coconut chutney', 65.00, 45, true),
    ('44444444-4444-4444-8444-444444444405', v_canteen_id, v_cat_meals, 'Rajma Chawal Bowl', 'Homestyle Punjabi kidney bean curry over steamed basmati rice', 80.00, 35, true),
    ('44444444-4444-4444-8444-444444444406', v_canteen_id, v_cat_meals, 'Chole Bhature', 'Spiced chickpea curry served with two fluffy bhaturas and pickle', 90.00, 30, true),
    ('44444444-4444-4444-8444-444444444407', v_canteen_id, v_cat_meals, 'Veg Mini Thali', '2 rotis, dal fry, seasonal sabzi, jeera rice, and raita', 110.00, 40, true),
    ('44444444-4444-4444-8444-444444444408', v_canteen_id, v_cat_beverages, 'Masala Chai', 'Freshly brewed ginger-cardamom milk tea', 15.00, 120, true),
    ('44444444-4444-4444-8444-444444444409', v_canteen_id, v_cat_beverages, 'Cold Coffee', 'Chilled blended espresso with milk and cocoa', 50.00, 45, true),
    ('44444444-4444-4444-8444-444444444410', v_canteen_id, v_cat_beverages, 'Fresh Lime Soda', 'Refreshing sweet-salted nimbu soda with ice', 30.00, 60, true),
    ('44444444-4444-4444-8444-444444444411', v_canteen_id, v_cat_fast_food, 'Veg Grill Sandwich', 'Three-layer toasted vegetable cheese sandwich with green chutney', 55.00, 35, true),
    ('44444444-4444-4444-8444-444444444412', v_canteen_id, v_cat_fast_food, 'Veg Hakka Noodles', 'Wok-tossed noodles with crisp bell peppers, cabbage, and soy-garlic sauce', 75.00, 30, true)
  on conflict (id) do update
  set category_id = excluded.category_id,
      name = excluded.name,
      description = excluded.description,
      price = excluded.price,
      stock_quantity = excluded.stock_quantity,
      is_available = excluded.is_available;

  -- 6. Development-only demo college joining code (create only if none active yet)
  if not exists (
    select 1
    from private.college_joining_codes
    where college_id = v_college_id
      and is_active = true
  ) then
    perform private.create_or_rotate_college_joining_code(v_college_id, 'CB-NICE-2026');
  end if;
end;
$$;
