# CampusBite — College Canteen Pre-Ordering Web App

A mobile-first college canteen pre-ordering web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Supabase**.

Students can pre-order food before or during lunch breaks, collect their meals using a unique pickup token, and pay at the counter—reducing queues and wait times.

---

## Development Progress

### Phase 1: Project Foundation (Completed)

- Next.js 15 App Router + TypeScript + Tailwind CSS setup
- Modular `src/` directory architecture
- Browser and server Supabase client setup (`@supabase/ssr` + generated `Database` types)
- Read-only Supabase health endpoint (`GET /api/health`)
- Reusable UI components (`src/components/ui`) and role-specific layout shells (`src/components/layout`)
- Vercel-compatible configuration and `.gitignore` protecting environment secrets

### Phase 2: Database Schema, Relationships & Security (Completed)

- Multi-college / multi-canteen PostgreSQL schema in [supabase/migrations](file:///d:/123/supabase/migrations)
- Strongly typed database definitions generated in [src/types/database.ts](file:///d:/123/src/types/database.ts)
- Transactional RPC functions for atomic order placement, daily pickup token generation, idempotency, stock reservation/restoration, status transitions, and counter payment recording
- Least-privilege table grants and Row Level Security (RLS) across all application tables
- `public.orders` added to `supabase_realtime` publication
- Development-only sample data in [supabase/seed.sql](file:///d:/123/supabase/seed.sql)
- Detailed schema, function, and RLS reference in [docs/database-architecture.md](file:///d:/123/docs/database-architecture.md)

### Phase 3: Authentication, Registration & Role-Based Access Control (Completed)

- Email & password authentication with Supabase Auth and `@supabase/ssr` cookie session management ([src/middleware.ts](file:///d:/123/src/middleware.ts), [src/lib/supabase/middleware.ts](file:///d:/123/src/lib/supabase/middleware.ts))
- Student registration (`/register`), email verification & resend, PKCE/OTP callbacks (`/auth/callback`, `/auth/confirm`), and recovery onboarding (`/onboarding`)
- Hashed, non-sequential college joining codes (`private.college_joining_codes`) with persistent rate limiting (`private.joining_code_attempts`) via `public.complete_student_onboarding`
- Forgot password (`/forgot-password`) and password reset (`/reset-password`) flows
- Role-based route protection for `/student/*` and `/canteen/*` (plus `/unauthorized` when a canteen admin has no active canteen assignment)
- Student and Canteen Admin profile pages (`/student/profile`, `/canteen/profile`, `/profile`) allowing name and password updates while protecting role, college, and canteen assignments
- Full auth, joining code, and canteen admin provisioning documentation in [docs/auth-and-rbac.md](file:///d:/123/docs/auth-and-rbac.md)

### Phase 4: Canteen Dashboard & Navigation Structure (Completed)

- Responsive Canteen Admin shell ([canteen-shell.tsx](file:///d:/123/src/components/layout/canteen-shell.tsx)) with persistent desktop sidebar, collapsible tablet sidebar, mobile drawer, top status bar, conditional multi-canteen selector (`POST /api/canteen/select`), and profile dropdown
- Read-only Canteen Dashboard (`/canteen`) backed by single-pass Postgres aggregation RPC `public.get_canteen_dashboard_summary` ([20261212075344_add_canteen_dashboard_summary_rpc.sql](file:///d:/123/supabase/migrations/20261212075344_add_canteen_dashboard_summary_rpc.sql)) and `GET /api/canteen/dashboard`
- Timezone-aware (`Asia/Kolkata` default) summary KPIs (Today's Orders, Pending, Accepted, Preparing, Ready for Pickup, Completed Today, Today's Revenue from `paid_at`, Unavailable Items), operational status card, 10 most recent orders, quick navigation, manual refresh, and skeleton/empty/error states
- Structured placeholder routes for `/canteen/orders`, `/canteen/menu`, and `/canteen/settings`, plus `/canteen/profile`

### Phase 5: Menu Management, Food Categories, Stock & Availability (Completed)

- Complete Menu Management workspace at `/canteen/menu` ([canteen-menu-client.tsx](file:///d:/123/src/components/canteen/menu/canteen-menu-client.tsx)) scoped to the currently selected authorized canteen
- 5 live Supabase summary cards distinguishing active items, available items, manually unavailable items, out-of-stock items, and active categories
- Category CRUD, up/down reordering, and activate/deactivate controls ([category-manager-modal.tsx](file:///d:/123/src/components/canteen/menu/category-manager-modal.tsx), `/api/canteen/categories`)
- Add & Edit food item workflows ([food-item-form-modal.tsx](file:///d:/123/src/components/canteen/menu/food-item-form-modal.tsx)) with optimistic concurrency protection (`updated_at`), quick atomic stock adjustments ([quick-stock-modal.tsx](file:///d:/123/src/components/canteen/menu/quick-stock-modal.tsx)), one-click availability toggles, and soft archive/restore ([archive-confirm-modal.tsx](file:///d:/123/src/components/canteen/menu/archive-confirm-modal.tsx))
- Private `menu-images` Supabase Storage bucket with magic-byte validation (`/api/canteen/menu/image`), client-side resizing/compression, signed URL previews, and orphaned-file cleanup ([20261212080851_menu_management_archival_and_storage.sql](file:///d:/123/supabase/migrations/20261212080851_menu_management_archival_and_storage.sql))
- Search by name, Category/Availability/Stock (`<= 5` low stock) filters, and 5 sort modes

### Phase 6: Student Dashboard, Navigation & Food Menu Interface (Completed)

- Mobile-first Student shell ([student-shell.tsx](file:///d:/123/src/components/layout/student-shell.tsx)) with compact header (logo, college, canteen / multi-canteen switcher, profile link) and sticky 4-tab bottom navigation (`Home`, `Cart`, `Orders`, `Profile`)
- Student routes at `/student`, `/student/menu` (shared menu component), `/student/cart`, `/student/orders`, and `/student/profile`
- Student-safe menu RPC `public.get_student_canteen_menu` ([20261212082104_student_menu_rpc_and_stock_rls.sql](file:///d:/123/supabase/migrations/20261212082104_student_menu_rpc_and_stock_rls.sql)), `GET /api/student/menu`, and `POST /api/student/canteen/select`
- Canteen operational status strip, horizontally scrollable active non-empty category tabs, partial case-insensitive search, sorting (`Default`, `Price: Low to High`, `Price: High to Low`, `Name: A to Z`), lazy-loaded signed Storage images with fallback placeholders, and mobile bottom-sheet item details ([food-item-detail-sheet.tsx](file:///d:/123/src/components/student/food-item-detail-sheet.tsx))

### Phase 7: Cart Management, Pickup Time Selection, Order Placement & Token Generation (Completed)

- Centralized, student-scoped persistent cart context ([cart-context.tsx](file:///d:/123/src/components/student/cart-context.tsx), [cart-storage.ts](file:///d:/123/src/lib/student/cart-storage.ts)) with cross-tab synchronization, logout cleanup, single-canteen switch confirmation dialog, and inactivity revalidation
- Add-to-Cart and `[-] N [+]` quantity controls ([quantity-stepper.tsx](file:///d:/123/src/components/student/quantity-stepper.tsx)) synced across the food menu, food detail sheet, and `/student/cart`, plus floating cart summary bar and Cart tab item count badge in [student-shell.tsx](file:///d:/123/src/components/layout/student-shell.tsx)
- Live database cart revalidation (`/student/cart`, `POST /api/student/cart/validate`, `public.validate_student_cart`) flagging unavailable items, insufficient stock caps, and menu price changes with explicit student confirmation before checkout
- Dynamic timezone-aware pickup slot checkout (`/student/checkout`, `GET /api/student/slots`, `public.get_student_pickup_slots`), Pay at Pickup summary, idempotent atomic order placement (`POST /api/student/orders`, `public.place_order` in [20261212083210_phase7_cart_validation_slots_and_order_placement.sql](file:///d:/123/supabase/migrations/20261212083210_phase7_cart_validation_slots_and_order_placement.sql)), interrupted submission recovery (`GET /api/student/orders`), and SSR order token confirmation page (`/student/orders/[orderId]`)

### Phase 8: Canteen Order Management, Food Preparation & Operational Settings (Completed)

- Complete Canteen Order Management workspace at `/canteen/orders` ([canteen-orders-client.tsx](file:///d:/123/src/components/canteen/orders/canteen-orders-client.tsx)) with 7 status summary cards, live-counted status tabs (defaulting to **New Orders**), search by token/student, date range presets (retaining older unresolved orders), pickup slot filter, sorting, pagination, and Order Details drawer ([order-detail-drawer.tsx](file:///d:/123/src/components/canteen/orders/order-detail-drawer.tsx))
- Enforced order lifecycle transitions up to `Ready for Pickup` (`placed -> accepted -> preparing -> ready_for_pickup`), mandatory rejection/cancellation reasons ([order-reason-modal.tsx](file:///d:/123/src/components/canteen/orders/order-reason-modal.tsx)), optimistic status concurrency check (`40001`), and `orders.preparing_at` timestamp tracking ([20261212084834_phase8_order_ops_preparing_ts_and_settings.sql](file:///d:/123/supabase/migrations/20261212084834_phase8_order_ops_preparing_ts_and_settings.sql))
- Aggregated **Kitchen Preparation Summary** ([kitchen-prep-summary-card.tsx](file:///d:/123/src/components/canteen/orders/kitchen-prep-summary-card.tsx)) summing quantities across `accepted` & `preparing` orders with pickup slot filtering and overdue highlights
- Editable Canteen Operational Settings (`/canteen/settings`, [canteen-settings-client.tsx](file:///d:/123/src/components/canteen/settings/canteen-settings-client.tsx)) and quick ordering control ([quick-ordering-toggle.tsx](file:///d:/123/src/components/canteen/quick-ordering-toggle.tsx)) with confirmation on stopping orders and backend validation preventing incompatible schedule/capacity changes against active unresolved orders

### Phase 9: Supabase Realtime, Live Order Reception, Student Tracking, History & Cancellation (Completed)

- Targeted Supabase Realtime subscriptions on `public.orders` and `public.canteen_settings` ([20261212085942_phase9_realtime_canteen_settings_and_student_orders_rpcs.sql](file:///d:/123/supabase/migrations/20261212085942_phase9_realtime_canteen_settings_and_student_orders_rpcs.sql)) with automatic reconnect detection, controlled 15s fallback polling when disconnected, `Live` / `Reconnecting` / `Offline` status badges ([realtime-status-badge.tsx](file:///d:/123/src/components/ui/realtime-status-badge.tsx)), and channel cleanup on logout or canteen switching
- Live Canteen Order Reception, Dashboard KPIs, and Kitchen Preparation Summary ([canteen-realtime-context.tsx](file:///d:/123/src/components/canteen/canteen-realtime-context.tsx)) with batched refresh requests, temporary new-order highlights, deduplicated alerts, and user-enabled Web Audio notification chimes ([sound.ts](file:///d:/123/src/lib/realtime/sound.ts))
- Live Student Order Tracking (`/student/orders/[orderId]`, [student-order-tracking-client.tsx](file:///d:/123/src/components/student/student-order-tracking-client.tsx)), compact homepage **Active Order** banner ([active-orders-banner.tsx](file:///d:/123/src/components/student/active-orders-banner.tsx)), and prioritized in-app notifications ([notification-center.tsx](file:///d:/123/src/components/ui/notification-center.tsx), [student-realtime-context.tsx](file:///d:/123/src/components/student/student-realtime-context.tsx))
- Complete `/student/orders` workspace ([student-orders-client.tsx](file:///d:/123/src/components/student/student-orders-client.tsx)) separating Active Orders and paginated/filterable Order History (`All Orders`, `Completed`, `Cancelled`, `Rejected`; `All Time`, `Last 7 Days`, `Last 30 Days`), preserving historical canteen names & item snapshots
- Eligible student order cancellation (`placed` status only) via [cancel-order-modal.tsx](file:///d:/123/src/components/student/cancel-order-modal.tsx) and `PATCH /api/student/orders/[orderId]` with atomic stock/slot restoration and concurrent acceptance conflict handling (`409`)

> Token verification, counter payment recording, and order completion remain deferred to Phase 10.

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript
- **Styling:** Tailwind CSS 3
- **Backend & Database:** Supabase (PostgreSQL 17, Auth, Realtime)
- **Deployment Target:** Vercel

---

## Project Structure

```text
.
├── .env.example                             # Safe template for Supabase environment variables
├── .gitignore                               # Ignores .env*, node_modules, .next, and build artifacts
├── docs/
│   ├── auth-and-rbac.md                     # Phase 3 auth, joining codes & admin provisioning guide
│   └── database-architecture.md             # Phase 2 schema, functions, and RLS documentation
├── next.config.ts                           # Next.js configuration (Vercel-ready)
├── package.json                             # Dependencies and npm scripts
├── postcss.config.mjs                       # PostCSS configuration
├── supabase/
│   ├── migrations/                          # Production database migrations (synced with Supabase)
│   └── seed.sql                             # Development-only demo college, canteen, menu & joining code
├── tailwind.config.ts                       # Tailwind theme tokens & design system
├── tsconfig.json                            # Strict TypeScript config with @/* path alias
└── src/
    ├── middleware.ts                        # Next.js session refresh & role-based route protection
    ├── app/
    │   ├── api/
    │   │   ├── auth/
    │   │   │   ├── destination/route.ts     # Server role destination resolver
    │   │   │   └── logout/route.ts          # Server sign-out endpoint
    │   │   ├── canteen/
    │   │   │   ├── categories/route.ts
    │   │   │   ├── dashboard/route.ts
    │   │   │   ├── menu/
    │   │   │   │   ├── route.ts
    │   │   │   │   └── image/route.ts
    │   │   │   ├── orders/
    │   │   │   │   ├── route.ts
    │   │   │   │   └── [orderId]/route.ts
    │   │   │   ├── payments/route.ts
    │   │   │   ├── pickup/route.ts
    │   │   │   ├── select/route.ts
    │   │   │   └── settings/route.ts
    │   │   ├── student/
    │   │   │   ├── canteen/select/route.ts
    │   │   │   ├── menu/route.ts
    │   │   │   ├── cart/validate/route.ts
    │   │   │   ├── slots/route.ts
    │   │   │   └── orders/
    │   │   │       ├── route.ts
    │   │   │       └── [orderId]/route.ts
    │   │   └── health/route.ts              # Health & read-only Supabase connectivity check
    │   ├── auth/
    │   │   ├── callback/route.ts            # PKCE & OTP verification callback
    │   │   ├── confirm/route.ts             # Token hash confirmation route
    │   │   └── error/page.tsx               # Expired/invalid link error view
    │   ├── login/page.tsx                   # Common Student & Canteen Admin login
    │   ├── register/page.tsx                # Student registration with college joining code
    │   ├── onboarding/page.tsx              # Incomplete student college assignment recovery
    │   ├── forgot-password/page.tsx         # Password reset request
    │   ├── reset-password/page.tsx          # Password update page
    │   ├── profile/page.tsx                 # Role-aware redirect to profile page
    │   ├── unauthorized/page.tsx            # Access denied / missing canteen assignment page
    │   ├── (student)/                       # Mobile-first Student routes (protected)
    │   │   ├── layout.tsx
    │   │   └── student/
    │   │       ├── page.tsx
    │   │       ├── menu/page.tsx
    │   │       ├── cart/page.tsx
    │   │       ├── checkout/page.tsx
    │   │       ├── orders/
    │   │       │   ├── page.tsx
    │   │       │   └── [orderId]/page.tsx
    │   │       └── profile/page.tsx
    │   ├── (canteen)/                       # Desktop-friendly Canteen Admin routes (protected)
    │   │   ├── layout.tsx
    │   │   └── canteen/
    │   │       ├── page.tsx
    │   │       ├── menu/page.tsx
    │   │       ├── orders/page.tsx
    │   │       ├── pickup/page.tsx
    │   │       ├── settings/page.tsx
    │   │       └── profile/page.tsx
    │   ├── globals.css
    │   ├── layout.tsx
    │   └── page.tsx                         # Public landing & auth entry page
    ├── components/
    │   ├── auth/                            # AuthShell, LoginForm, RegisterForm, OnboardingForm, etc.
    │   ├── layout/                          # BrandMark, StudentShell, CanteenShell
    │   ├── profile/                         # ProfileManager
    │   ├── system/                          # SupabaseStatusBadge
    │   └── ui/                              # Button, LinkButton, Card, Badge, TextField, PasswordField, Alert, etc.
    ├── lib/
    │   ├── auth/                            # Redirect sanitizer, callback handler, server session context
    │   ├── env.ts                           # Safe public environment variable helpers
    │   ├── utils.ts                         # Class name utility
    │   └── supabase/
    │       ├── client.ts                    # Typed browser Supabase client (@supabase/ssr)
    │       ├── middleware.ts                # Session refresh & route guard logic
    │       ├── server.ts                    # Typed server Supabase client (@supabase/ssr)
    │       └── health.ts                    # Read-only Supabase Auth health check
    └── types/
        ├── database.ts                      # Generated Supabase Database TypeScript types
        └── index.ts                         # Shared TypeScript types
```

---

## Local Setup Instructions

### 1. Prerequisites

- Node.js `>= 18.18.0` (Node 20/22 LTS recommended)
- npm `>= 9.x`
- A Supabase project (URL + Publishable Key)

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:

```bash
cp .env.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

> **Security Note:** Never commit `.env.local` or expose `service_role` / secret keys in `NEXT_PUBLIC_*` variables.

### 4. Database Migrations & Development Seed Data

- Production migrations live in `supabase/migrations/` and are applied via Supabase MCP or Supabase CLI (`supabase db push`).
- Development sample data lives in `supabase/seed.sql` (includes demo joining code `CB-NICE-2026` for the demo college in non-production environments).

### 5. Supabase Auth Configuration

See [docs/auth-and-rbac.md](file:///d:/123/docs/auth-and-rbac.md) for:
- Configuring Redirect URLs (`/auth/callback`, `/auth/confirm`, `/reset-password`)
- Keeping email verification enabled
- Configuring Custom SMTP for real-user testing
- Rotating joining codes and provisioning `canteen_admin` accounts

### 6. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 7. Verification & Testing Commands

```bash
npm run typecheck         # TypeScript type checking (tsc --noEmit)
npm run lint              # ESLint checks
npm run test:unit         # Pure TypeScript business-logic unit tests
npm run build             # Production build check
```

For isolated integration & load harnesses (against a running production server and isolated test fixtures):

```bash
npm run test:integration  # Security, storage, concurrency, lifecycle & Realtime suite
npm run test:load         # Controlled load benchmark (--users=10, 25, 50)
```

---

## Additional Documentation & Operations Guides

- [Database Architecture & Security Model](file:///d:/123/docs/database-architecture.md)
- [Authentication, Joining Codes & Canteen Admin Provisioning](file:///d:/123/docs/auth-and-rbac.md)
- [MVP Pilot Operational Checklist & Waiting-Time Study](file:///d:/123/docs/pilot-checklist.md)
- [Phase 11 Audit, Load & Production Readiness Report](file:///d:/123/docs/phase-11-audit-report.md)

---

## Deployment Prerequisites & Known MVP Limitations

- **Runtime**: Target Node.js `>= 20.x` LTS on Vercel (`18.18` triggers Supabase SDK deprecation warnings).
- **Required Env Vars**: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (never expose `service_role` keys).
- **Supabase Auth**: Configure Custom SMTP (Resend/Postmark/SES) and set production `/auth/callback`, `/auth/confirm`, `/reset-password` redirect URLs before onboarding real students.
- **Pay at Pickup MVP Scope**: Supports Cash and direct counter UPI verification only; no online gateways, refunds, QR scanning, or automatic wastage/no-show stock restoration.
- **Troubleshooting**: Failed RPCs, status conflicts (`409`), and storage upload failures log non-sensitive error codes/order IDs to Vercel/Next.js server logs; inspect Postgres/Auth logs via Supabase Dashboard.
