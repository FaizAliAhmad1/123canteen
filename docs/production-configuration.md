# Production Configuration

## 1. Environment Variables

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public (Browser + SSR) | Production Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public (Browser + SSR) | Production Supabase publishable/anon key |

- Never expose `SUPABASE_SERVICE_ROLE_KEY` or Supabase MCP tokens in `NEXT_PUBLIC_*` variables or Vercel runtime.
- Keep `.env.local` out of Git (excluded by `.gitignore`).

## 2. Supabase Production Setup

1. **Authentication → URL Configuration**:
   - **Site URL**: `https://<your-vercel-production-domain>`
   - **Redirect URLs**:
     - `https://<your-vercel-production-domain>/auth/callback`
     - `https://<your-vercel-production-domain>/auth/confirm`
2. **Authentication → Providers → Email**:
   - Enable **Confirm email** for production student sign-ups.
   - Enable **Allow new users to sign up**.
3. **Authentication → SMTP Settings (Required for Pilot)**:
   - Configure a custom SMTP provider (e.g., Resend, Brevo, Postmark) with a verified sender domain so student verification and password reset emails are not blocked by Supabase's default 2–4 emails/hour limit.
4. **Storage**:
   - Verify the private `menu-images` bucket exists with RLS policies restricting uploads/deletes to authorized `canteen_admin` users and signed URL reads to authenticated users.
5. **Realtime**:
   - Verify `public.orders` and `public.canteen_settings` are in the `supabase_realtime` publication.
