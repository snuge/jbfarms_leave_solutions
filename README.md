# jbfarms_leave_solutions

JB Farms leave management system, version 15. Public repo.

## What is where

- Root app: V15 (`v15stcd`, newest source, last touched Dec 4 2026). This is the working copy.
- `archive/fileup1-2026-12-03`: previous stable rebuild (last touched Dec 3 2026). Reference only.
- `archive/v14-2026-11-29`: prior structured release (last touched Nov 29 2026). Reference only.
- `VERSIONS.md`: full version map by last-modified date, including everything deliberately left out of this repo.

Older builds (v5-v12, single-file HTML builds, calculators, docs, brand assets) stay on disk under `Desktop\JB-Farms-Leave-Systems\` and are listed in `VERSIONS.md`. They are not in this repo, to keep the working tree focused.

## Run

```powershell
cp .env.example .env.local   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

Sign in with a staff registration number (for example `JB1001`) and the initial password defined in `src/lib/config.ts`. Accounts created with the default password must set a personal password on first sign-in.

## Database (Supabase)

Schema migrations, RLS policies, workflow RPCs, Storage buckets, and Realtime setup live under `supabase/migrations/`. The `manage-staff` Edge Function lives under `supabase/functions/manage-staff/index.ts`, and `supabase/seed-remote.mjs` idempotently provisions the 11 departments, 5 leave types, holidays, and 59 staff accounts.

## Contribute

`main` is the working branch. Open changes against it. `archive/` is frozen reference, do not edit it in place.
