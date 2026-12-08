# V14 — JB Farms Leave Management on Vite + React + TypeScript

Same app as `../v13structured`, new framework. The look is v13's own look:
`src/v13css/` is a verbatim copy of the v13 stylesheets in the same cascade
order, the icons are the v13 inline-SVG set, and every view uses the v13
markup (ids, classes, dialogs, animations). Only the machinery changed
(React components + TypeScript instead of classic scripts).

## Run

- `npm install`
- `npm run dev` — local dev server (usually http://localhost:5173)
- `npm run typecheck` — TypeScript with zero errors
- `npm test` — vitest suite
- `npm run build` — typecheck + production bundle (`dist/`)
- `npm run preview` — serve the production bundle

Sign in with any reg number (e.g. `JB1001`) and password `password`; you will
be asked to set your own password on first login.

## Where things live

- `src/v13css/` — verbatim v13 styles (do not restyle here; change markup instead)
- `src/lib/` — pure logic: reg, hash, balance, colors, dates, status, docs,
  csvImport, search, sound
- `src/policy/` — leavePolicy (entitlements/eligibility), approvalChain
- `src/data/` — seed (59 users, types, holidays, sample leaves)
- `src/store/` — types, migrations, balance, DbContext (localStorage `jbfarms-v14`, migrates v13/v12)
- `src/auth/` — reg-number login, lockout, password change
- `src/components/` — shell + shared dialogs (native `<dialog>`, same ids as v13)
- `src/pages/` — one module per view, same view ids (`view-dashboard`, …)
- `public/` — PWA shell: manifest, `sw.js`, v13 icons/logos, vendored Inter
- `src/logic.test.ts` — 21 vitest tests (reg, balance, ledger, colors, dates,
  policy, chain, csv import, docs, search, letters)

## Notes

- localStorage only, like v13: hash-chained activity record, demo-grade
  client hashing, push-ready without server keys. A backend is still required
  for tamper-proof, server-enforced guarantees (see v13 docs).
- Deliberate framework-driven differences from v13 (see ASSUMPTIONS.md):
  React state keeps form input across navigation, dialogs are React-driven
  native `<dialog>` elements, charts keep the v13 canvas drawing code.
