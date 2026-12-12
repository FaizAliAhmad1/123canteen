# Database Architecture & Security (Phase 2)

This document describes the PostgreSQL schema, relationships, transactional business-logic functions, and Row Level Security (RLS) policies implemented for **CampusBite** on Supabase.

---

## 1. Schema Overview & Relationships

All internal identifiers use `uuid` (`gen_random_uuid()`), monetary fields use exact `numeric(10, 2)`, and timestamps use `timestamptz`.

### Tables

| Table | Purpose | Key Constraints |
|---|---|---|
| `public.colleges` | Multi-college tenant root | `unique (name)`, non-blank checks |
| `public.canteens` | Canteens per college | `college_id -> colleges(id)` (`ON DELETE RESTRICT`), `unique (college_id, name)` |
| `public.profiles` | User profile linked to `auth.users` | `id -> auth.users(id)` (`ON DELETE CASCADE`), `college_id -> colleges(id)`, `role` (`student \| canteen_admin`), `unique (email)` |
| `public.canteen_staff` | Assigns `canteen_admin` users to canteens | `canteen_id -> canteens(id)`, `user_id -> profiles(id)`, `unique (canteen_id, user_id)` |
| `public.menu_categories` | Per-canteen food categories | `canteen_id -> canteens(id)`, `unique (canteen_id, name)`, `unique (id, canteen_id)` |
| `public.menu_items` | Food items with price, stock & archival | Composite FK `(category_id, canteen_id) -> menu_categories(id, canteen_id)`, `price >= 0`, `stock_quantity >= 0`, `is_archived` / `archived_at` consistency check, delete trigger blocks hard deletion if referenced by `order_items` |
| `public.canteen_settings` | 1-to-1 ordering window & capacity config | `unique canteen_id -> canteens(id)`, `timezone` defaults to `'Asia/Kolkata'`, `max_orders_per_slot > 0`, `slot_duration_minutes` in `1..180` |
| `public.orders` | Student pre-orders & counter tokens | `unique (canteen_id, order_number)`, `unique (student_id, idempotency_key)`, payment/completion consistency checks |
| `public.order_items` | Immutable snapshot of ordered items | `order_id -> orders(id)` (`ON DELETE CASCADE`), `menu_item_id -> menu_items(id)` (`ON DELETE SET NULL`), `quantity > 0`, `subtotal = round(unit_price * quantity, 2)` |
| `private.canteen_token_counters` | Atomic daily pickup token sequence | `primary key (canteen_id, token_date)` (not exposed via Data API) |

### Enums

- `public.user_role`: `'student'`, `'canteen_admin'`
- `public.order_status`: `'placed'`, `'accepted'`, `'preparing'`, `'ready_for_pickup'`, `'completed'`, `'cancelled'`, `'rejected'`
- `public.payment_status`: `'unpaid'`, `'paid'`
- `public.payment_method`: `'cash'`, `'upi'`

### Integrity Triggers

- `private.set_updated_at()`: Automatically updates `updated_at` on `UPDATE`.
- `private.guard_profile_immutable_fields()`: Prevents `authenticated`/`anon` callers from modifying `id`, `email`, `role`, or `college_id` on `public.profiles`.
- `private.guard_canteen_ownership_immutable()`: Prevents moving `canteens`, `menu_categories`, `menu_items`, or `canteen_settings` across colleges/canteens.
- `private.ensure_order_has_items()`: `DEFERRABLE INITIALLY DEFERRED` constraint trigger ensuring every committed `orders` row has at least one `order_items` row.

---

## 2. Database Functions & Business Logic

Direct `INSERT`/`UPDATE`/`DELETE` on `public.orders` and `public.order_items` is revoked from `anon` and `authenticated`. All order mutations run through `SECURITY DEFINER` RPC functions (`SET search_path = ''`, explicit `auth.uid()` and authorization checks inside):

1. **`public.place_order(p_canteen_id, p_requested_pickup_time, p_idempotency_key, p_items)`**
   - Verifies caller is an authenticated `student` belonging to the same active `college` as the active `canteen`.
   - Serializes duplicate submissions using a transaction-level advisory lock on `(student_id, idempotency_key)` and returns the existing order (`idempotent_replay: true`) on replay.
   - Locks `public.canteen_settings` (`FOR UPDATE`) to validate `is_accepting_orders`, ordering hours, pickup hours in canteen `timezone`, and slot capacity (`max_orders_per_slot`).
   - Locks requested `public.menu_items` in ascending `id` order (`FOR UPDATE`) to prevent deadlocks and overselling, verifies item/category availability and stock, deducts stock, computes `total_amount` from database prices, generates a unique daily token (`T-YYMMDD-NNN`), and inserts `orders` (`placed`, `unpaid`, `payment_method = NULL`) + `order_items` atomically.
2. **`public.update_order_status(p_order_id, p_new_status, p_reason)`**
   - Enforces lifecycle `placed -> accepted -> preparing -> ready_for_pickup -> completed`.
   - Rejects transitions out of terminal statuses (`completed`, `cancelled`, `rejected`).
   - Allows students to cancel only when `order_status = 'placed'`; allows authorized canteen staff to reject `placed` orders or cancel active orders.
   - Calls `private.restore_order_stock_once(p_order_id)` on `cancelled` or `rejected` transitions (`stock_restored` guard prevents double restoration).
   - Blocks `completed` unless `payment_status = 'paid'`.
3. **`public.cancel_order(p_order_id, p_reason)`**, **`public.reject_order(p_order_id, p_reason)`**, **`public.complete_order(p_order_id)`**
   - Explicit convenience wrappers delegating to `public.update_order_status`.
4. **`public.record_order_payment(p_order_id, p_payment_method)`**
   - Executable only by authorized `canteen_admin` staff assigned to `orders.canteen_id`.
   - Records `cash` or `upi` counter payment (`payment_status = 'paid'`, `paid_at = now()`) on active, unpaid orders.

---

## 3. Row Level Security (RLS) & Access Control

- **Unauthenticated (`anon`)**: All table privileges revoked; zero access.
- **Non-recursive helpers in `private` schema**:
  - `private.current_user_college_id()`
  - `private.is_canteen_staff(p_canteen_id)`
  - `private.can_canteen_admin_view_student(p_student_id)`
- **Policies (`authenticated`)**:
  - `colleges`: Read-only access to the user's own active college.
  - `canteens`: Students view active canteens in their college; assigned staff view and update `name`/`is_active` for their assigned canteens.
  - `profiles`: Users view and update `full_name` on their own profile; assigned canteen staff can view profiles of students who placed orders at their canteen. Role, email, and `college_id` are protected by both column-level `GRANT UPDATE (full_name)` and `guard_profile_immutable_fields`.
  - `canteen_staff`: Staff can view their own canteen assignments; writes are restricted to backend/admin SQL.
  - `menu_categories`, `menu_items`, `canteen_settings`: Students read active/available records for active canteens in their college; assigned canteen staff manage records for their assigned canteens only.
  - `orders`, `order_items`: Students read their own orders/items; assigned canteen staff read orders/items for their assigned canteens. Direct writes are blocked.
- **Student Menu Visibility & Data Minimization (`Phase 6`)**:
  - `menu_items_select_policy` requires `is_archived = false AND is_available = true AND stock_quantity > 0` for students.
  - `public.get_student_canteen_menu(p_canteen_id)` (`SECURITY INVOKER`, `SET search_path = ''`, granted to `authenticated`) validates `student` role + college ownership, computes effective operational status in the canteen's timezone, returns only active non-empty categories and orderable items, and omits internal `stock_quantity` and admin fields.

---

## 4. Supabase Realtime & Sample Data

- `public.orders` is added to the `supabase_realtime` publication; Postgres RLS `SELECT` policies scope real-time events per student and assigned canteen staff.
- Development-only seed data lives separately in [supabase/seed.sql](file:///d:/123/supabase/seed.sql) (1 demo college, 1 demo canteen, default `Asia/Kolkata` settings, 4 categories, and 12 sample menu items).

---

## 5. Menu Management RPCs & Supabase Storage (`menu-images`)

- **Menu Management RPCs (`SECURITY INVOKER`, `SET search_path = ''`, granted to `authenticated`)**:
  - `public.get_canteen_menu_overview(p_canteen_id)`: Returns summary counts (`total_active_items`, `available_items`, `manually_unavailable_items`, `out_of_stock_items`, `archived_items`, `active_categories`), categories with item counts, and items for the authorized canteen.
  - `public.adjust_menu_item_stock(p_menu_item_id, p_mode, p_amount)`: Atomic row-locked (`FOR UPDATE`) `'set'` or `'delta'` stock adjustment rejecting negative stock and serializing cleanly with `place_order`.
  - `public.update_menu_item_details(...)`: Updates item details with optimistic `updated_at` concurrency check (`40001` conflict if stale stock edit) and preserves live stock when `p_update_stock = false`.
  - `public.archive_menu_item(p_menu_item_id, p_archive)` & `public.toggle_menu_item_availability(p_menu_item_id, p_is_available)`: Soft-archive/restore (preserving stock and manual availability) and independent availability toggle.
  - `public.reorder_menu_categories(p_canteen_id, p_ordered_category_ids)`: Atomically updates `display_order`.
- **Supabase Storage (`menu-images` private bucket, max 2 MB, JPEG/PNG/WebP)**:
  - Path format: `<canteen_id>/<menu_item_id>/<timestamp>-<uuid>.<ext>`.
  - `storage.objects` RLS policies allow assigned canteen admins (`private.can_manage_canteen_menu_image`) to upload/update/delete images for their assigned canteens, and allow assigned staff + same-college students (`private.can_view_canteen_menu_image`) to retrieve signed URLs.

---

## 6. Student Cart Validation, Dynamic Pickup Slots & Enhanced Order Placement (`Phase 7`)

Applied in [20261212083210_phase7_cart_validation_slots_and_order_placement.sql](file:///d:/123/supabase/migrations/20261212083210_phase7_cart_validation_slots_and_order_placement.sql):

- **`public.validate_student_cart(p_canteen_id, p_items)`** (`SECURITY DEFINER`, `STABLE`, `SET search_path = ''`, granted to `authenticated`)
  - Validates student role, college/canteen authorization, and effective canteen ordering status (`canteen_settings` timezone-aware).
  - Revalidates each requested item against `menu_items` and `menu_categories` for archival (`is_archived`), category activation (`mc.is_active`), manual availability (`is_available`), stock sufficiency, and confirmed price changes (`expected_unit_price`).
  - Preserves stock privacy by exposing `max_allowed_quantity` (`stock_quantity`) only when `stock_quantity < requested_quantity`, returning `null` for normally stocked or unavailable items.
- **`public.get_student_pickup_slots(p_canteen_id)`** (`SECURITY DEFINER`, `STABLE`, `SET search_path = ''`, granted to `authenticated`)
  - Generates today's pickup slots dynamically from `canteen_settings` (`pickup_start_time`, `pickup_end_time`, `slot_duration_minutes`, `timezone`), excludes expired slots (`slot_start <= now()`), aggregates active non-cancelled/non-rejected order counts per bucket against `max_orders_per_slot`, and exposes only `slot_start`, `slot_end`, `is_full`, and `is_available` without leaking other students' orders.
- **Updated `public.place_order(p_canteen_id, p_requested_pickup_time, p_idempotency_key, p_items, p_expected_total)`** (`SECURITY DEFINER`, `SET search_path = ''`, granted to `authenticated`)
  - Enforces strict idempotency matching across `canteen_id`, `requested_pickup_time`, item `(menu_item_id, quantity)` pairs, and `p_expected_total`, rejecting key reuse with different contents (`23505`).
  - Anchors pickup slot bucketing to `pickup_start_time` matching `get_student_pickup_slots` under `canteen_settings` row lock (`FOR UPDATE`).
  - Verifies confirmed `expected_unit_price` per item and optional `p_expected_total` against live database prices inside the same `FOR UPDATE OF menu_items` transaction before deducting stock and creating the `placed` / `unpaid` order and token.

---

## 7. Canteen Order Management, Preparation Timestamps & Operational Settings (`Phase 8`)

Applied in [20261212084834_phase8_order_ops_preparing_ts_and_settings.sql](file:///d:/123/supabase/migrations/20261212084834_phase8_order_ops_preparing_ts_and_settings.sql):

- **`orders.preparing_at`**: Records when food preparation begins (`clock_timestamp()`) alongside `accepted_at`, `ready_at`, `completed_at`, and `paid_at`.
- **Updated `public.update_order_status(p_order_id, p_new_status, p_reason, p_expected_current_status)`**:
  - Enforces optimistic status checks via `p_expected_current_status` (`40001` concurrency conflict if stale interface overwrites newer status).
  - Requires non-empty cancellation/rejection reasons for canteen staff.
  - Restricts staff cancellation to `placed` and `accepted` statuses only—blocking ordinary cancellation once preparation (`preparing` / `ready_for_pickup`) has started.
- **`public.get_canteen_orders_workspace(...)`** (`SECURITY INVOKER`, `STABLE`, `SET search_path = ''`):
  - Single-pass backend query returning order status summary counts (including older unresolved active orders), Kitchen Preparation Summary (`accepted` + `preparing` item aggregation optionally filtered by pickup slot), scheduled pickup slot options, and filtered/sorted/paginated order details.
- **`public.toggle_canteen_accepting_orders(...)` & `public.update_canteen_operational_settings(...)`** (`SECURITY INVOKER`, `SET search_path = ''`):
  - Lock `canteen_settings` row (`FOR UPDATE`) to coordinate cleanly against concurrent student `place_order` transactions.
  - Reject incompatible schedule/capacity changes that would orphan active unresolved orders or under-size active pickup slot capacity.

---

## 8. Supabase Realtime & Student Order History / Tracking RPCs (`Phase 9`)

Applied in [20261212085942_phase9_realtime_canteen_settings_and_student_orders_rpcs.sql](file:///d:/123/supabase/migrations/20261212085942_phase9_realtime_canteen_settings_and_student_orders_rpcs.sql):

- **Realtime Publication**:
  - `public.orders` (student-scoped `student_id=eq.<userId>` and staff-scoped `canteen_id=eq.<canteenId>`).
  - `public.canteen_settings` added to `supabase_realtime` so students viewing an authorized canteen receive live open/closed and schedule changes without subscribing per menu item.
- **`public.get_student_orders_feed(p_history_status, p_history_date_range, p_history_limit, p_history_offset)`** (`SECURITY DEFINER`, `STABLE`, `SET search_path = ''`, granted to `authenticated`):
  - Enforces `student` role and `o.student_id = auth.uid()`.
  - Returns all unresolved active orders sorted by requested pickup time (`ready_for_pickup` prioritized first) regardless of historical date filters, plus paginated/filterable historical orders (`completed`, `cancelled`, `rejected`) sorted newest to oldest while preserving `canteen_name` and `order_items` snapshots even if a canteen or menu item is deactivated later.
- **`public.get_student_order_detail(p_order_id)`** (`SECURITY DEFINER`, `STABLE`, `SET search_path = ''`, granted to `authenticated`):
  - Strictly scoped to `o.student_id = auth.uid()` and `student` role, returning complete historical snapshots, canteen name, and timeline timestamps.

---

## 9. Pickup Counter, Pay at Pickup Completion & Payment History (`Phase 10`)

Applied in [20261212091329_phase10_pickup_payment_completion_and_revenue.sql](file:///d:/123/supabase/migrations/20261212091329_phase10_pickup_payment_completion_and_revenue.sql):

- **Staff Attribution & Pickup Idempotency (`public.orders`)**:
  - Added `paid_by uuid REFERENCES public.profiles(id)`, `completed_by uuid REFERENCES public.profiles(id)`, and `pickup_idempotency_key text`.
  - Added partial unique index `orders_canteen_pickup_idempotency_idx` on `(canteen_id, pickup_idempotency_key) WHERE pickup_idempotency_key IS NOT NULL`.
  - Added non-recursive helper `private.can_canteen_admin_view_colleague(p_target_profile_id)` and updated `profiles_select_policy` so assigned staff sharing a canteen can read colleague collector names in payment/pickup audit trails.
- **Collection Eligibility & Atomic Pay-at-Pickup RPCs**:
  - Updated **`public.record_order_payment(p_order_id, p_payment_method, p_expected_updated_at)`**: restricts payment recording to `order_status = 'ready_for_pickup'`, records `paid_by = auth.uid()`, enforces single full-amount payment (`payment_status = 'unpaid' -> 'paid'`), and raises `40001` on stale `updated_at`.
  - Created **`public.complete_pickup_order(p_order_id, p_payment_method, p_pickup_idempotency_key, p_expected_updated_at)`** (`SECURITY DEFINER`, `SET search_path = ''`, granted to `authenticated`):
    - Locks the order row (`FOR UPDATE`) and verifies assigned `canteen_admin` access (`private.is_canteen_staff(orders.canteen_id)`).
    - Supports idempotent replay when `pickup_idempotency_key` matches an already completed order (`idempotent_replay: true`) without duplicating payment timestamps or modifying pre-recorded payment details.
    - Rejects orders not in `ready_for_pickup` (including already `completed`, `cancelled`, `rejected`, `placed`, `accepted`, `preparing`) or with stale `updated_at` (`40001` conflict).
    - When `payment_status = 'unpaid'`, atomically validates `p_payment_method IN ('cash', 'upi')`, marks `paid`, records `paid_at` / `paid_by`, marks `order_status = 'completed'`, and records `completed_at` / `completed_by` in one transaction.
    - When `payment_status = 'paid'`, preserves existing payment records untouched and completes physical handover only.
- **Workspace & Reporting RPCs (`SECURITY INVOKER`, `STABLE`, `SET search_path = ''`)**:
  - Updated **`public.get_canteen_dashboard_summary(p_canteen_id)`**: returns `today_cash_revenue`, `today_upi_revenue`, `today_paid_orders`, and `ready_unpaid_amount` strictly from recorded `paid` payments on non-cancelled/non-rejected orders in the canteen's timezone.
  - Created **`public.get_canteen_pickup_workspace(p_canteen_id, p_token)`**: executes exact case-insensitive token verification within the authorized canteen, lists live `ready_for_pickup` orders ordered by `requested_pickup_time` with overdue detection (`is_overdue`, `overdue_minutes`), today's recent completed orders, and pickup KPIs.
  - Created **`public.get_canteen_payment_history(p_canteen_id, p_date_preset, p_date_from, p_date_to, p_payment_method, p_search, p_limit, p_offset)`**: returns Cash/UPI summary breakdown and paginated payment logs with `recorded_by_name`.
- **Documented MVP Operational Limitation (Uncollected Prepared Orders)**:
  - Overdue uncollected `ready_for_pickup` orders are flagged visually at the pickup counter without automatic cancellation, automatic completion, or stock restoration; formal food wastage and uncollected-order accounting workflows remain deferred to a post-MVP phase.
