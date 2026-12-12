# Backup and Recovery Procedure

## 1. What Needs to Be Backed Up

- **PostgreSQL Schema & Data**: `colleges`, `canteens`, `profiles`, `canteen_staff`, `menu_categories`, `menu_items`, `canteen_settings`, `orders`, `order_items`, `private.college_joining_codes`.
- **Migration History**: Preserved in Git under `supabase/migrations/`.
- **Storage**: Food images in the `menu-images` bucket.

## 2. Manual Backup Commands

Export schema and data using `pg_dump` (or Supabase Dashboard → Database → Backups if on Pro plan):

```bash
# Schema only
npx supabase db dump --linked -f backup-schema.sql

# Data only (store encrypted, NEVER commit to GitHub)
npx supabase db dump --linked --data-only -f backup-data.sql
```

## 3. Recovery

- **Accidental schema change**: Apply a forward-fix migration via `npx supabase db push`.
- **Failed Vercel deployment**: Promote the previous stable deployment in Vercel Dashboard.
- **Data loss**: Restore from the latest encrypted `backup-data.sql` in an isolated staging project first, verify integrity, then restore to production.
