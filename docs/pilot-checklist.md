# CampusBite MVP Pilot Operational Checklist & Measurement Guide

This guide covers daily canteen operations, payment reconciliation, exception handling, launch preparation, and pilot queue-time measurement procedures.

---

## 1. Daily Opening Checklist (Canteen Admin)

1. **Review Menu & Prices (`/canteen/menu`)**:
   - Confirm active items and prices in Indian Rupees (`₹`). Remember that price changes affect **new** orders only; existing orders keep their snapshot prices.
   - Verify categories (`Breakfast`, `Snacks`, `Meals`, `Beverages`, etc.) are active for the day.
2. **Set Initial Stock Quantities (`/canteen/menu`)**:
   - Set whole-number stock quantities matching kitchen prep capacity before opening orders.
   - Keep `is_available = false` manually for items temporarily withheld even when stock is non-zero.
3. **Verify Operational Schedule & Slot Capacity (`/canteen/settings`)**:
   - Confirm **Accepting Orders** toggle is enabled.
   - Verify **Ordering Start/End Times**, **Pickup Start/End Times**, **Slot Duration** (e.g. `15` minutes), **Max Orders per Slot**, and timezone (`Asia/Kolkata`).
4. **Enable Order Sound Alerts (`/canteen/orders`)**:
   - Click the sound notification toggle in the canteen top bar after logging in (required once per browser session due to browser autoplay policies).

---

## 2. During Service: Kitchen & Pickup Counter SOP

### Separate Counter Workflow
Assign one staff member (or station) to **Kitchen Prep (`/canteen/orders`)** and one to **Pickup Counter (`/canteen/pickup`)** during peak lunch rush when staffing allows:

1. **Kitchen Prep (`/canteen/orders`)**:
   - Monitor **New Orders** -> **Accept Order** (or **Reject Order** with a clear reason if capacity/stock cannot be fulfilled).
   - Batch-cook efficiently using the **Kitchen Preparation Summary** table (`Accepted` + `Preparing` item counts, filterable by pickup slot).
   - Transition orders `Accepted -> Start Preparing -> Mark as Ready`.
2. **Pickup Counter (`/canteen/pickup`)**:
   - Student arrives and presents their **Order Token** (e.g., `T-261212-001`).
   - Enter the token in **Order Token Lookup** (press `Enter`) or select from **Ready for Pickup** sorted by pickup window.
   - Confirm **Student Name**, **Food Items & Quantities**, and **Total Payable**.
   - **Collect Pay at Pickup**:
     - **Cash**: Count and collect exact cash before handing over food.
     - **Direct UPI**: Verify the settled payment inside the canteen's UPI merchant app or bank alert. **Never rely solely on a screenshot on the student's phone.** The application records manually verified counter payments and does not query external UPI gateways.
   - Hand over the food and click **Confirm Payment & Complete Order**.
   - Click **Next Order** to immediately reset and focus the token field.

---

## 3. Exception Handling & Manual Procedures

### Interrupted Payment or Completion Request (Preventing Double Charges)
If a network dropout or page reload occurs after clicking **Confirm Payment & Complete Order**:
1. **Do not collect payment a second time yet.**
2. Click **Check Latest Order Status** in `/canteen/pickup` or re-enter the Order Token cleanly.
3. Because `/canteen/pickup` sends an idempotent `completionKey` per draft and `complete_pickup_order` enforces row locks (`40001` conflict protection):
   - If the original request succeeded on the server, the order displays **Already Collected / Paid** with its original timestamp and payment method.
   - If it remained `ready_for_pickup` / `unpaid`, the request can be safely retried once.

### Temporarily Disconnected Internet
- Both Student and Canteen apps display a connection indicator (`Live` / `Reconnecting` / `Offline`) and switch to 15-second fallback polling while Realtime is disconnected, catching up automatically upon reconnection.
- During a complete canteen outage, note verbal token checks against previously loaded **Ready for Pickup** lists and reconcile any manual handovers in `/canteen/pickup` as soon as connectivity returns.

### Permanently Uncollected Prepared Food & Wastage (MVP Manual Policy)
- Overdue `ready_for_pickup` orders remain flagged with `Overdue Xm` badges at `/canteen/pickup`.
- **Never** automatically cancel prepared food or restore prepared stock back into `menu_items.stock_quantity`, because cooked ingredients have already been consumed.
- At closing time, log any permanently uncollected prepared food on the canteen's physical wastage sheet and review unpaid overdue items before closing. Formal software-tracked wastage write-offs, student no-show penalties, and online refund flows are deferred beyond the MVP.

### End-of-Day Payment Reconciliation
1. Open **`/canteen` Dashboard** -> review **Daily Payment & Collection Summary** (`Total Collected Today`, `Cash Payments`, `Direct UPI Payments`, `Paid Orders Today`, `Outstanding Ready Orders`).
2. Open **`/canteen/orders#payment-history`** -> filter by **Today** + **Cash** / **UPI** -> verify physical cash drawer and UPI merchant settlement totals match recorded transactions and collector attribution (`Recorded By`).

---

## 4. Staff Onboarding & First College Initialization (Pre-Launch)

1. Remove all development seed/test records before production launch (see `docs/phase-11-audit-report.md` Section 22).
2. Create the real college and canteen in SQL (`public.colleges`, `public.canteens`, `public.canteen_settings` with `Asia/Kolkata`).
3. Generate the college joining code via SQL:
   ```sql
   select private.create_or_rotate_college_joining_code('<real-college-uuid>');
   ```
4. Invite canteen staff via **Supabase Dashboard -> Authentication -> Users -> Invite user** and run:
   ```sql
   select private.provision_canteen_admin(
     p_user_id    := '<auth-user-uuid>',
     p_full_name  := '<Staff Name>',
     p_email      := '<staff-email>',
     p_college_id := '<real-college-uuid>',
     p_canteen_id := '<real-canteen-uuid>'
   );
   ```

---

## 5. Supabase Backup & Recovery Posture

- **Current Plan Reality**: On Supabase Free / hobby tier without Paid Point-in-Time Recovery (PITR) add-on, automated continuous PITR backups are **not** included by default; manual logical exports (`pg_dump` via Supabase CLI / direct Postgres connection) should be scheduled before schema migrations and prior to launch.
- Upgrade to Supabase Pro (or enable daily backup add-ons + PITR) before onboarding hundreds of daily real-money counter orders if automated point-in-time recovery is required.

---

## 6. Pilot Evaluation & Waiting-Time Measurement Procedure

### Operational Metrics Query (Supabase SQL)
Run in Supabase SQL Editor for a target `p_canteen_id` and date window:

```sql
select
  count(*) as total_placed,
  count(*) filter (where accepted_at is not null) as total_accepted,
  count(*) filter (where order_status = 'completed') as total_completed,
  count(*) filter (where order_status = 'cancelled') as total_cancelled,
  count(*) filter (where order_status = 'rejected') as total_rejected,
  count(*) filter (
    where order_status = 'ready_for_pickup'
      and requested_pickup_time < now()
  ) as currently_overdue_uncollected,
  round(avg(extract(epoch from (accepted_at - created_at)) / 60.0)
    filter (where accepted_at is not null)::numeric, 2) as avg_accept_minutes,
  round(avg(extract(epoch from (ready_at - preparing_at)) / 60.0)
    filter (where ready_at is not null and preparing_at is not null)::numeric, 2) as avg_prep_minutes,
  round((
    100.0 * count(*) filter (where ready_at is not null and ready_at <= requested_pickup_time)
    / nullif(count(*) filter (where ready_at is not null), 0)
  )::numeric, 1) as pct_ready_by_pickup_start,
  count(distinct student_id) filter (
    where student_id in (
      select student_id from public.orders
      where canteen_id = '<canteen-uuid>'
      group by student_id having count(*) >= 2
    )
  ) as repeat_students,
  coalesce(sum(total_amount) filter (
    where payment_status = 'paid' and order_status not in ('cancelled', 'rejected')
  ), 0) as collected_revenue_inr
from public.orders
where canteen_id = '<canteen-uuid>'
  and created_at >= (date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '7 days') at time zone 'Asia/Kolkata';
```

### Physical Queue Waiting-Time Study (Manual Comparison)
Because software timestamps cannot measure how long a student stands physically in line at the counter, run a 3-day observation during peak lunch hours:
1. **Baseline (Traditional Walk-up Queue — 20 sampled students)**:
   - Record $T_{\text{join}}$ (time student joins counter queue), $T_{\text{pay}}$ (payment completed), and $T_{\text{handover}}$ (food received).
   - Traditional waiting time = $T_{\text{handover}} - T_{\text{join}}$.
2. **Pre-Order Pickup Counter (CampusBite — 20 sampled students)**:
   - Record $T_{\text{arrive\_counter}}$ (time student reaches pickup counter during their slot) and $T_{\text{handover}}$ (after token verification, Pay at Pickup, and handover).
   - Pickup waiting time = $T_{\text{handover}} - T_{\text{arrive\_counter}}$.
3. Compare median and 95th-percentile physical counter wait times before expanding campus-wide.
