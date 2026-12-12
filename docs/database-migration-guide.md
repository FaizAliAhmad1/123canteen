# Database Migration Guide

All schema changes, RLS policies, indexes, triggers, and RPCs live in `supabase/migrations/` in chronological order (16 migrations from Phase 2 through Phase 12).

## Applying Migrations to Production

1. Link the Supabase CLI to the production project:
   ```bash
   npx supabase link --project-ref <production-project-ref>
   ```
2. Review pending migrations before applying:
   ```bash
   npx supabase db push --dry-run
   ```
3. Apply verified migrations:
   ```bash
   npx supabase db push
   ```
4. Regenerate TypeScript types if schema/RPCs changed:
   ```bash
   npx supabase gen types typescript --linked > src/types/database.ts
   ```

## Rules

- Never apply unverified migrations directly to production.
- Never run `supabase db reset` on production.
- Keep migrations backward-compatible with the currently deployed Vercel build.
