# Phase 11 Audit, Testing & Production Readiness Report

**Application:** CampusBite — College Canteen Pre-Ordering Web Application  
**Date:** 2026-12-12  
**Connected Supabase Project:** `tcfwvzsfrcolygvuaujt` (PostgreSQL `17.12.0.002`, region `ap-northeast-1`)  
**Stack:** Next.js `15.5.29` (App Router), React `19.1.0`, TypeScript `5.8.3`, Tailwind CSS `3.4.19`, `@supabase/ssr` `0.7.0`, `@supabase/supabase-js` `2.75.0`

---

## 1. Complete Application Audit Summary

A complete inspection of `src/`, `supabase/migrations/` (15 versioned migrations), environment/Git configuration, Supabase schema/RLS/column privileges/Storage/Realtime/Advisors, dependencies, and runtime behavior was executed. No major architectural rewrites or scope-expanding features were introduced. Targeted security hardening, database indexing, error boundaries, logout cookie cleanup, automated unit/integration/load test harnesses, and a measured auth-context round-trip optimization were completed.

---

## 2. Features Verification Matrix

| Workflow / Capability | Verification Status | Notes / Method |
|---|---|---|
| Student onboarding & joining code validation + rate limiting | **Passed** | `tests/integration/phase11-e2e.mjs` Section B against Supabase RPC `complete_student_onboarding` |
| Student login, session cookie SSR refresh, logout cleanup | **Passed** | `tests/integration/phase11-e2e.mjs` Sections B/C + `post-opt-ssr-e2e.mjs` |
| Email verification send & Password recovery email delivery (real inbox) | **Blocked / External** | Requires Custom SMTP configured in Supabase Dashboard; PKCE/OTP route handlers `/auth/callback`, `/auth/confirm`, `/reset-password` build and pass HTTP routing |
| College & multi-canteen isolation + menu browsing/search/categories | **Passed** | `tests/integration/phase11-e2e.mjs` Section C + `post-opt-ssr-e2e.mjs` |
| Cart calculation, client storage isolation & server cart validation | **Passed** | `tests/unit/core-logic.test.mjs` + `tests/load/phase11-load-test.mjs` (`/api/student/cart/validate`) |
| Dynamic pickup slots, checkout, atomic order placement, token generation | **Passed** | `tests/integration/phase11-e2e.mjs` Sections F/G + `post-opt-ssr-e2e.mjs` |
| Canteen dashboard, Cash/UPI daily breakdown, unpaid/cancelled exclusion | **Passed** | Verified in Phase 10 E2E + `tests/load/phase11-load-test.mjs` (`/api/canteen/dashboard`) |
| Menu category/item CRUD, stock adjustment, availability toggle, archival | **Passed** | `tests/integration/phase11-e2e.mjs` Section D (`create_menu_item`, `adjust_menu_item_stock`, price snapshot preservation) |
| Food image magic-byte validation, private Storage signed URLs & deletion | **Passed** | `tests/integration/phase11-e2e.mjs` Section D |
| Order reception, acceptance, rejection, kitchen prep summary, ready state | **Passed** | `tests/integration/phase11-e2e.mjs` Sections F/G/H + `post-opt-ssr-e2e.mjs` |
| Pickup token lookup, eligibility checks, Cash & UPI payment, atomic completion, payment history | **Passed** | `tests/integration/phase11-e2e.mjs` Section G + `post-opt-ssr-e2e.mjs` |
| Live student tracking, active order notifications, history, cancellation | **Passed** | `tests/integration/phase11-e2e.mjs` Sections E/G/H + `post-opt-ssr-e2e.mjs` |
| Interactive Chrome DevTools viewport & physical smartphone DOM check | **Blocked / Not Executed** | Chrome DevTools MCP (`chrome_devtools`) was unavailable in this session; mobile/desktop HTML SSR and Tailwind CSS layout rules were audited statically |

---

## 3. Bugs Discovered

1. **[Medium / Security] Direct `SELECT` exposure on `public.menu_items.stock_quantity`**: Because `authenticated` held table-wide `SELECT` privileges on `public.menu_items`, any student JWT could directly query PostgREST (`/rest/v1/menu_items?select=id,name,stock_quantity`) and read internal stock counts despite `get_student_canteen_menu` omitting them.
2. **[Medium / Security & Session Hygiene] Missing security headers & stale canteen preference cookies on logout**: `next.config.ts` omitted explicit `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and `Content-Security-Policy` headers, and `/api/auth/logout` did not explicitly clear `campusbite_selected_canteen` / `campusbite_student_canteen` cookies across account switches.
3. **[Medium / Error Handling & Diagnostics] Missing application error boundaries & stale health metadata**: No custom `error.tsx`, `global-error.tsx`, `not-found.tsx`, or route-group error boundaries existed, `/api/health` still reported `"phase": 1`, and `POST /api/canteen/menu/image` / `POST /api/canteen/menu` forwarded raw internal error messages on 500/400 failures.
4. **[Low / Performance] Unindexed foreign keys & sequential college lookup in `getAuthContext()`**: Supabase Performance Advisor flagged `orders.paid_by` and `orders.completed_by` without indexes, and `getAuthContext()` made a separate round-trip for `colleges` plus repeated SSR calls between layouts and pages.
5. **[Low / Formatting Edge Case] `formatPickupSlotRange` on invalid timestamps**: Returned `"-- - --"` instead of `"--"` when given invalid start timestamps (caught by new unit test).

---

## 4. Bugs Fixed

- **Migration 15** ([20261212093307_phase11_security_hardening_and_indexes.sql](file:///d:/123/supabase/migrations/20261212093307_phase11_security_hardening_and_indexes.sql)):
  - Revoked `SELECT` on `menu_items.stock_quantity` from `authenticated`, added `public.create_menu_item(...)` (`SECURITY DEFINER`), switched vetted role-verified menu/dashboard RPCs to `SECURITY DEFINER`, and added partial covering indexes `orders_paid_by_idx` and `orders_completed_by_idx`.
- **HTTP Headers & Auth Cookie Cleanup**:
  - Added hardened `headers()` configuration in [next.config.ts](file:///d:/123/next.config.ts).
  - Updated [logout/route.ts](file:///d:/123/src/app/api/auth/logout/route.ts) to delete both canteen preference cookies on sign-out.
- **Error Boundaries, API Logging & Cleanup**:
  - Added [not-found.tsx](file:///d:/123/src/app/not-found.tsx), [error.tsx](file:///d:/123/src/app/error.tsx), [global-error.tsx](file:///d:/123/src/app/global-error.tsx), student [error.tsx](file:///d:/123/src/app/(student)/student/error.tsx), and canteen [error.tsx](file:///d:/123/src/app/(canteen)/canteen/error.tsx).
  - Updated [menu/route.ts](file:///d:/123/src/app/api/canteen/menu/route.ts) to use `create_menu_item`, sanitized 500 error responses + added non-sensitive structured `console.error` diagnostics across order/pickup/image routes, and removed `"phase": 1` from [health/route.ts](file:///d:/123/src/app/api/health/route.ts).
- **Formatting & Auth Context Optimization**:
  - Fixed invalid timestamp handling in [format.ts](file:///d:/123/src/lib/canteen/format.ts).
  - Embedded `colleges(id, name)` inside `profiles` query and wrapped `getAuthContext()` with React `cache()` in [session.ts](file:///d:/123/src/lib/auth/session.ts).

---

## 5. Remaining Issues / Blockers Classified by Severity

| Severity | Item | Classification / Impact | Remediation |
|---|---|---|---|
| **Critical** | None known in implemented application code | — | — |
| **High** | Custom SMTP not yet verified for pilot email delivery | **External Blocker**: Supabase built-in email cannot support real multi-student verification / reset volume | Configure Custom SMTP (Resend/Postmark/SES) in Supabase Dashboard before pilot |
| **High** | Real browser & physical mobile device viewport verification | **Not Executed (Blocked)**: Chrome DevTools MCP unavailable in session; physical smartphones unavailable | Run manual smoke & DevTools responsive check (`320px`–`1440px`) on Chrome/Android/iOS before launch |
| **Medium** | `npm audit --omit=dev` advisory on `postcss <= 8.5.22` via `next@15.5.29` | Two vulnerabilities (`moderate` + `high` on PostCSS CSS parser/sourceMappingURL); fix requires breaking upgrade to `next@16.5.1` | Low runtime risk since users cannot inject raw CSS into Next.js build pipeline; schedule Next.js major upgrade post-MVP |
| **Medium** | Leftover Phase 11 isolated test data in dev database | In the resumed session without Supabase MCP `execute_sql`, `Phase11` test users/colleges/orders could not be cleaned from Postgres | Run SQL cleanup block in Section 22 via Supabase SQL Editor before pilot launch |
| **Low** | Supabase default `node` runtime warning on Node `18.18.0` | `@supabase/supabase-js` warns Node 18 is deprecated | Set Vercel Project & local CI Node runtime to `20.x` LTS |

---

## 6. Authentication & Authorization Test Results

- **Passed**: Joining-code validation (`P11-JOIN-A` case-insensitive -> `role='student'`, `college_id=collegeA`), persistent rate limiting (5 bad attempts -> 6th blocked with `RATE_LIMITED` even with valid code), `profiles` immutability (student attempt to update `role`/`college_id` denied), open-redirect sanitization (`https://`, `//`, `\\` blocked), logout cookie clearing, unauthenticated `/canteen/pickup` (`307` -> `/login`), unauthenticated APIs (`401`), student blocked from `/canteen/*` (`307` / `403`), cross-canteen Admin B blocked from Canteen A (`403`).
- **Blocked**: Live email inbox verification delivery & reset-password email token round-trip (requires external Custom SMTP).

---

## 7. Database Security Audit Results

- Verified `rls_enabled = true` on all 9 `public` tables; `anon` has zero table/column privileges.
- Verified `orders` and `order_items` grant `SELECT` only to `authenticated`; all writes require `SECURITY DEFINER` RPCs.
- Verified `private.college_joining_codes`, `private.joining_code_attempts`, and `private.canteen_token_counters` live in `private` schema (inaccessible via PostgREST).
- Verified via restricted student JWT that `menu_items.stock_quantity` returns permission denied on direct `SELECT`, while `get_student_canteen_menu` returns `200` without exposing `stock_quantity`.
- Verified Student A cannot read Student B's profile/orders, Student C (College B) cannot view Canteen A data, and Admin B cannot access Canteen A data.

---

## 8. Supabase Database Advisor Findings

- **`get_advisors(performance)` after Migration 15**: **0 `unindexed_foreign_keys`**, **0 missing PKs**. Only 4 informational `unused_index` hints on low-volume/empty index tables (`orders_paid_by_idx`, `orders_completed_by_idx`, `profiles_role_idx`, `orders_canteen_completed_at_idx`).
- **`get_advisors(security)`**: Flags `authenticated_security_definer_function_executable` (`WARN`) on intentional `SECURITY DEFINER` API RPCs in `public` (`place_order`, `update_order_status`, `record_order_payment`, `complete_pickup_order`, `complete_student_onboarding`, etc.); every function has `SET search_path = ''` and explicit caller authentication + role/tenant validation inside.

---

## 9. Database Integrity & Migration Audit

- Local SQL migrations (`supabase/migrations/`, 15 files) matched remote migration history (`20261212073015` through `20261212093307`) when inspected before Migration 15 sync verification; Migration 15 `20261212093307` was applied cleanly via MCP `apply_migration` and confirmed via `list_migrations`.
- Verified check constraints, non-negative prices/stock, order-item snapshots preserved after menu price updates (`₹30` order preserved when item updated to `₹35`), terminal-status lockouts, single stock restoration, and Pay at Pickup unpaid-completion rejection.

---

## 10. Concurrency Test Results (`tests/integration/phase11-e2e.mjs`)

All executed concurrency races passed with exact HTTP + Postgres DB assertions:
- **Concurrent Stock Reservation (7 + 6 against stock 10)**: `[201, 409]` — no oversell, non-negative remaining stock.
- **Concurrent Pickup Slot Booking (2 students vs last 1 slot)**: `[201, 409]` — exact slot cap respected.
- **Concurrent Cancel vs Accept**: `[200, 409]` — mutually exclusive outcome.
- **Concurrent Stock Delta (`+5`) vs Student Order (`-3`) on stock 10**: Final DB stock `12` (zero lost updates).
- **Concurrent Payment Recording**: `[200, 409]` — recorded once.
- **Concurrent Pickup Completion**: `[200, 409]` — completed once.
- **Order Idempotency Replay vs Payload Conflict**: Same key + payload -> `200` (`idempotent_replay: true`); same key + modified payload -> `409`.

---

## 11 & 12. Load Testing Results & Maximum Concurrent Users Tested

**Harness:** `tests/load/phase11-load-test.mjs` running locally against `next start -p 3000` (Windows, Node `18.18.0`) hitting remote Supabase `ap-northeast-1` (Tokyo).  
**Important Note:** Virtual users reused pre-authenticated student/staff session cookies to stress API, Postgres locks, and order completion pipelines without flooding Auth rate limits. Maximum concurrent load tested: **50 simultaneous virtual users** (`100` / `200` not executed to avoid free-tier quota saturation).

### Baseline Before `session.ts` Optimization

| Concurrency | Orders Placed & Completed | Unexpected Errors | Menu Avg / p95 (ms) | PlaceOrder Avg / p95 (ms) | PickupComplete Avg / p95 (ms) | Total Elapsed (ms) |
|---:|---:|---:|---:|---:|---:|---:|
| **10 users** | 10 / 10 | 0 | 1630.5 / 1744.3 | 1247.2 / 1353.5 | 1312.5 / 1402.1 | 12,818.3 |
| **25 users** | 25 / 25 | 0 | 1520.2 / 1709.2 | 1301.5 / 1564.6 | 1910.0 / 3223.9 | 15,486.1 |
| **50 users** | 50 / 50 | 0 | 2078.2 / 2309.4 | 2172.0 / 2595.6 | 1471.5 / 1563.5 | 16,157.7 |

---

## 13. Performance Optimization Measurements (25 Concurrent Users)

An intermediate experiment that ran 3 parallel PostgREST queries inside `getAuthContext()` *degraded* 25-user `placeOrder` avg latency from `1301.5 ms` to `7261.6 ms` due to free-tier PgBouncer/PostgREST connection burst queuing (`3x` simultaneous queries). Reverting the 3-way fan-out while keeping the `colleges(id, name)` embed inside `profiles` + React `cache()` deduplication produced genuine improvements across core transactional paths:

| Operation (25 concurrent users) | Before Avg / p95 (ms) | After Avg / p95 (ms) | Delta (Avg / p95) |
|---|---:|---:|---|
| `/api/student/slots` | 1206.1 / 1408.8 | **968.3 / 1087.4** | -19.7% / -22.8% |
| `/api/student/orders` (Place Order) | 1301.5 / 1564.6 | **1004.3 / 1111.2** | -22.8% / -29.0% |
| `/api/student/orders` (Orders List) | 1128.0 / 1168.3 | **888.7 / 917.9** | -21.2% / -21.4% |
| `/api/canteen/dashboard` | 1120.7 / 1146.8 | **883.5 / 885.3** | -21.2% / -22.8% |
| `/api/canteen/pickup` (Complete) | 1910.0 / 3223.9 | **1071.4 / 1103.2** | -43.9% / -65.8% |

*(Observed `/api/student/menu` avg/p95 in that cold-start post-restart run was `3291.3 / 3707.2 ms` due to initial serverless/TLS warmup).*

---

## 14. Realtime Reliability Test Results

- **Passed** (`tests/integration/phase11-e2e.mjs` Sections E & H): Live WebSocket Postgres Subscriptions delivered `12` canteen events and `11` student events (`first latency: 1544 ms` cross-region), delivered `0` events to unauthorized College B Student C, and recovered missed state transitions after simulated disconnect via API catch-up.
- **Verified in code**: Both `CanteenRealtimeProvider` and `StudentRealtimeProvider` cancel 15-second fallback polling timers when `connectionState === 'live'` and call `supabase.removeChannel()` on unmount/logout.

---

## 15. Mobile Responsiveness & Browser Compatibility Results

- **Status:** **Blocked / Not Executed in live browser** (`chrome_devtools` MCP unavailable; physical Android/iOS devices not attached).
- **Verified statically**: Responsive `StudentShell` bottom nav & `CanteenShell` sidebar/drawer layouts, Tailwind breakpoint grids, and `200` SSR HTML outputs for all 18 routes (`post-opt-ssr-e2e.mjs`). Manual Chrome/Edge/Safari mobile emulation (`320px`, `375px`, `390px`, `414px`, `768px`, `1024px`, `1440px`) is required before pilot sign-off.

---

## 16. Automated Test Results

| Command | Scope | Result | Timing / Run Stage |
|---|---|---|---|
| `npm run typecheck` | Strict TypeScript (`tsc --noEmit`) | **Passed (0 errors)** | Executed after final source edit |
| `npm run lint` | Next.js ESLint | **Passed (0 errors/warnings)** | Executed after final source edit |
| `npm run test:unit` | Pure unit suite (`6` tests in `tests/unit/core-logic.test.mjs`) | **Passed (6/6)** | Executed after final source edit |
| `npm run test:integration` | Full security, column-priv, storage, lifecycle, concurrency & Realtime suite (`tests/integration/phase11-e2e.mjs`) | **Passed** | Executed before `session.ts` refactor (`0` failures) |
| Post-optimization SSR + E2E smoke (`post-opt-ssr-e2e.mjs`) | All 18 public/student/canteen SSR routes + `404` + Student->Pickup->Complete UPI flow | **Passed (`routes_checked=18`)** | Executed **after** final `session.ts` edit |
| `npm run test:load` (`10`, `25`, `50` users) | Load tests (`tests/load/phase11-load-test.mjs`) | **Passed (`0` unexpected errors)** | 25-user benchmark re-run **after** final `session.ts` edit |

---

## 17. Resource Consumption & Capacity Estimates

### Observed Baseline
- **Database Size:** `13 MB` (Supabase Free tier limit: `500 MB`).
- **Storage (`menu-images`):** `0 bytes` resting (`2 MB`/image cap, JPEG/PNG/WebP; Supabase Free limit: `1 GB`).
- **Next.js Client Bundle:** Shared First Load JS `103 kB`; largest route `/canteen/orders` at `170 kB`.

### Pilot Capacity Projections (Estimated from Measured Patterns)
*Assumptions:* ~60–75% of registered students are daily active lunch users (`DAU`); up to ~20–25% of DAU are simultaneously active in the 15-minute pre-lunch peak window; ~2–3 active `orders` Realtime connections (1 per student tab + 1–2 per canteen counter/kitchen device). Supabase Free limits (reference estimates): `500 MB` DB, `200` concurrent Realtime connections, `2M` Realtime messages/mo, `5 GB` cached/uncached egress.

| Registered Students | Est. DAU (65%) | Est. Peak Simultaneous Users | Est. Peak Concurrent Realtime Conns | Free-Tier Viability Assessment |
|---:|---:|---:|---:|---|
| **100** | ~65 | ~15–20 | ~22 | **Comfortable** (well inside tested 50 concurrent user capacity & Realtime caps) |
| **500** | ~325 | ~70–85 | ~85–100 | **Tight on Email/Realtime**: Fits DB size easily, exceeds Supabase default 2–4 emails/hr SMTP completely without Custom SMTP; approaches 50–100 user concurrency |
| **1,000** | ~650 | ~150–180 | ~160–200 | **Exceeds Free Tier Margins**: High risk of hitting `200` concurrent Realtime connection cap and un-upgraded Vercel/Postgres connection burst ceilings; requires Supabase Pro + pooled compute |
| **5,000** | ~3,250 | ~750+ | ~800+ | **Not Supported on Free Tier**: Requires Supabase Pro/Team compute, PgBouncer sizing, custom SMTP with high daily quota, and load re-testing above 50 users |

---

## 18. Database Migrations Summary

All 15 production migrations reside cleanly in `supabase/migrations/`:
- Latest added in Phase 11: [20261212093307_phase11_security_hardening_and_indexes.sql](file:///d:/123/supabase/migrations/20261212093307_phase11_security_hardening_and_indexes.sql).

---

## 19. Production Build Results

- `npm run build` (`next build`) succeeded with exit code `0` after the final edit (`session.ts`), generating static (`/_not-found`) and dynamic App Router bundles with `Middleware: 75.3 kB`.

---

## 20 & 21. Pilot Operational Checklist & Known MVP Limitations

- Operational SOP, backup posture, and pilot wait-time measurement procedure: see [docs/pilot-checklist.md](file:///d:/123/docs/pilot-checklist.md).
- Known MVP limitations:
  - Pay at Pickup only (no integrated payment gateway, refunds, or automated UPI bank webhooks).
  - Uncollected overdue food triggers visual counter warnings only (manual wastage handling; no auto-cancellation or student penalties).
  - No QR/barcode token scanning in MVP (fast case-insensitive keyboard entry + clickable Ready queue).
  - Maximum concurrent load verified experimentally: `50` simultaneous virtual users.

---

## 22. Deployment Prerequisites & Pre-Launch Test Data Cleanup

Before deploying to Vercel and launching with real students:
1. Configure **Node.js `20.x` LTS** in Vercel Project Settings.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel Environment Variables.
3. Configure **Custom SMTP** in Supabase Auth (`mailer_autoconfirm = false`) and add production `/auth/callback`, `/auth/confirm`, `/reset-password` Redirect URLs.
4. Remove temporary Phase 11 test fixtures from Postgres via Supabase SQL Editor:
   ```sql
   do $$
   begin
     delete from public.order_items where order_id in (select id from public.orders where canteen_id in ('aa111111-1111-4111-8111-ccccccccccc1', 'bb111111-1111-4111-8111-ccccccccccc2'));
     delete from public.orders where canteen_id in ('aa111111-1111-4111-8111-ccccccccccc1', 'bb111111-1111-4111-8111-ccccccccccc2');
     delete from public.menu_items where canteen_id in ('aa111111-1111-4111-8111-ccccccccccc1', 'bb111111-1111-4111-8111-ccccccccccc2');
     delete from public.menu_categories where canteen_id in ('aa111111-1111-4111-8111-ccccccccccc1', 'bb111111-1111-4111-8111-ccccccccccc2');
     delete from public.canteen_staff where canteen_id in ('aa111111-1111-4111-8111-ccccccccccc1', 'bb111111-1111-4111-8111-ccccccccccc2');
     delete from public.canteen_settings where canteen_id in ('aa111111-1111-4111-8111-ccccccccccc1', 'bb111111-1111-4111-8111-ccccccccccc2');
     delete from public.canteens where id in ('aa111111-1111-4111-8111-ccccccccccc1', 'bb111111-1111-4111-8111-ccccccccccc2');
     delete from public.profiles where id in ('11111111-1111-4111-8111-111111111101','11111111-1111-4111-8111-111111111102','11111111-1111-4111-8111-111111111103','11111111-1111-4111-8111-111111111104','11111111-1111-4111-8111-111111111105','22222222-1111-4111-8111-222222222201','22222222-1111-4111-8111-222222222202');
     delete from public.colleges where id in ('aa111111-1111-4111-8111-aaaaaaaaaaa1', 'bb111111-1111-4111-8111-bbbbbbbbbbb2');
     delete from auth.identities where user_id in ('11111111-1111-4111-8111-111111111101','11111111-1111-4111-8111-111111111102','11111111-1111-4111-8111-111111111103','11111111-1111-4111-8111-111111111104','11111111-1111-4111-8111-111111111105','22222222-1111-4111-8111-222222222201','22222222-1111-4111-8111-222222222202');
     delete from auth.users where id in ('11111111-1111-4111-8111-111111111101','11111111-1111-4111-8111-111111111102','11111111-1111-4111-8111-111111111103','11111111-1111-4111-8111-111111111104','11111111-1111-4111-8111-111111111105','22222222-1111-4111-8111-222222222201','22222222-1111-4111-8111-222222222202');
   end $$;
   ```
5. Execute a manual browser & physical smartphone QA pass before announcing the pilot to students.

---

## 23. Final Production Readiness Classification

**Classification: `Ready with Minor Limitations`**

- **Supporting Evidence**: Zero unresolved critical code/database security bugs, passing unit/integration/concurrency/load suites up to 50 concurrent users, verified stock & slot atomicity, strict RLS + `menu_items.stock_quantity` column privilege isolation, hardened HTTP security headers, error boundaries, and clean production build.
- **Why not `Ready for Deployment` unconditionally**: Live Custom SMTP email verification delivery, interactive mobile browser/physical device UI verification (`320px`–`1440px`), and cleanup of the Phase 11 isolated test fixtures from the dev database remain prerequisite checklist items prior to opening access to real students.
