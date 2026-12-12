# Deployment Guide

## 1. Branching Strategy

- `main`: Stable production-ready code, connected to Vercel Production.
- `develop`: Active integration and preview testing, connected to Vercel Preview.
- `feature/*` / `fix/*`: Isolated branches merged into `develop` via Pull Request after local testing.

## 2. Continuous Integration

GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request to `main` and `develop`:
1. `npm ci`
2. `npm run typecheck`
3. `npm run lint`
4. `npm run test:unit`
5. `npm run build`

## 3. Vercel Setup

1. Import the private GitHub repository in Vercel.
2. Select **Next.js** as the framework preset, root directory `./`, Node.js `20.x`.
3. Set `main` as the Production branch and enable Preview deployments for `develop` and feature branches.
4. Configure Environment Variables separately for **Production** and **Preview**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
5. Deploy `develop` first for Preview testing, then merge to `main` for Production deployment.

## 4. Rollback Procedure

1. In Vercel Dashboard → **Deployments**, locate the last known-good deployment and click **Promote to Production**.
2. In Git, revert the problematic commit on `main` (`git revert <sha>`) and push.
3. **Important:** Rolling back Vercel does not revert Supabase database migrations. Never run destructive `DROP` statements against production order/payment data.
