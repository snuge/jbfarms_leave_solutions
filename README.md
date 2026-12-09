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
npm install
npm run dev
```

Sign in with a demo account issued by the site owner (any seeded registration number; the default password is defined in `src/lib/config.ts` and must be changed on first login).

## Contribute

`main` is the working branch. Open changes against it. `archive/` is frozen reference, do not edit it in place.
