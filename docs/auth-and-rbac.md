# Authentication, Joining Codes & Role-Based Access Control (Phase 3)

## 1. Authentication & Session Architecture

- **Provider:** Supabase Auth (Email & Password, email verification enabled, PKCE flow).
- **SSR & Cookies:** Managed via `@supabase/ssr` (`createBrowserClient`, `createServerClient`, and `src/middleware.ts`).
- **Server Verification:** All protected routes (`/student/*`, `/canteen/*`, `/onboarding`, `/profile`) and middleware verify the user session via `supabase.auth.getUser()` against Supabase Auth—never trusting unverified `getSession()` or client metadata.
- **Caching:** Authenticated/protected responses return `Cache-Control: private, no-store`.
- **Auth Callback & Recovery Routes:**
  - `GET /auth/callback`: Exchanges PKCE `code` (`exchangeCodeForSession`) or verifies `token_hash` + `type` (`verifyOtp`), validates `next` against open-redirect attacks, and routes recovery/invite flows to `/reset-password`, incomplete students to `/onboarding`, verified students to `/student`, and assigned admins to `/canteen`.
  - `GET /auth/confirm`: Handles `token_hash` + `type` email links using the same handler.
  - `GET /auth/error`: Displays user-friendly messages for expired/invalid links.

---

## 2. Student Registration & Joining Code System

### Registration & Onboarding Flow

1. Student registers at `/register` (`full_name`, `email`, `password`, `confirmPassword`, `joiningCode`).
2. `supabase.auth.signUp()` creates the user and sends a verification email redirecting to `/auth/callback?next=/onboarding`.
3. Any email address is accepted (personal or institutional).
4. After email verification, the authenticated user completes onboarding via `public.complete_student_onboarding(p_joining_code, p_full_name)`:
   - Verifies `auth.users.email_confirmed_at IS NOT NULL`.
   - Checks persistent rate limiting in `private.joining_code_attempts` (locks for 15 minutes after 5 failed attempts).
   - Normalizes and SHA-256 hashes the joining code and matches it against active codes in `private.college_joining_codes` for an active college.
   - Inserts `public.profiles` with `role = 'student'` hardcoded on the backend.
5. Incomplete accounts (authenticated in `auth.users` without a `public.profiles` row) are redirected to `/onboarding` and have zero RLS access to colleges, canteens, menus, or orders.

### Joining Code Administration (Trusted SQL Only)

Joining codes are stored hashed (`sha256`) in `private.college_joining_codes`, never exposed via Data API or `colleges` queries.

- **Generate or rotate a code** (returns plaintext once):
  ```sql
  select private.create_or_rotate_college_joining_code('<college-uuid>');
  ```
- **Deactivate a college's active code**:
  ```sql
  select private.deactivate_college_joining_code('<college-uuid>');
  ```

---

## 3. Canteen Admin Account Creation & Deactivation

There is **no public registration page** for `canteen_admin`. Accounts must be provisioned by the platform owner through a trusted administrative process:

### Step 1: Invite User in Supabase Auth (Secure Password Setup)

- In **Supabase Dashboard → Authentication → Users → Invite user**, enter the staff member's email address (or call `supabase.auth.admin.inviteUserByEmail(email, { redirectTo: '<app-url>/auth/callback?next=/reset-password' })` from a trusted server script using `SUPABASE_SERVICE_ROLE_KEY`).
- The invite email directs the staff member through `/auth/callback` to `/reset-password` to set their own password securely.

### Step 2: Provision Profile & Canteen Assignment

Run in Supabase SQL Editor (using the new user's UUID from `auth.users`):

```sql
select private.provision_canteen_admin(
  p_user_id    := '<auth-user-uuid>',
  p_full_name  := 'Canteen Manager Name',
  p_email      := 'manager@example.com',
  p_college_id := '<college-uuid>',
  p_canteen_id := '<canteen-uuid>'
);
```

### Step 3: Deactivate or Reassign a Canteen Admin

- **Revoke canteen assignment** (blocks `/canteen` access immediately):
  ```sql
  select private.revoke_canteen_admin_assignment('<auth-user-uuid>', '<canteen-uuid>');
  ```
- **Disable login completely**: Ban or delete the user in **Supabase Dashboard → Authentication → Users**.

---

## 4. Required Supabase Dashboard Configuration

1. **Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:3000` (local) / your production domain (production).
   - **Redirect URLs**:
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/auth/confirm`
     - `http://localhost:3000/reset-password`
     - Add corresponding `https://<your-domain>/...` entries before production launch.
2. **Authentication → Providers → Email**:
   - Keep **Confirm email** enabled (`mailer_autoconfirm = false`).
3. **Authentication → SMTP Settings (Required for Real-User Testing)**:
   - Supabase's default built-in SMTP has strict rate limits (e.g., low hourly caps and team-member restrictions). Configure a custom SMTP provider (Resend, Postmark, AWS SES, etc.) in Supabase Dashboard before real-user registration and password-recovery testing.
