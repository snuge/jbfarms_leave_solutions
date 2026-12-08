# V14 assumptions (ambiguous points, most reasonable defaults)

1. Target folder is `Desktop/v14` (created fresh; the earlier Vite scaffold was replaced in place).
2. "Same except the framework" means same screens, same flows, same rules, same look — React + TypeScript only changes the machinery.
3. The v13 look is reused verbatim: `src/v13css/` copies the v13 stylesheets in the same order, icons are the v13 inline-SVG set, assets (logos, icons, Inter woff2) are the v13 files. No restyling.
4. Working-day rule kept: Sundays off, Saturdays off except Security, public holidays off.
5. Balance stays single-source: `remaining = entitlement − approved − pending`, never negative; pending deducts at submit, restores on reject/cancel.
6. Document rules kept: PDF/JPG/PNG, 2 MB cap, inline under 1.5 MB; viewable by applicant, chain above, HR, GM; views are audit-logged.
7. Excel import uses the `xlsx` package (lazy-loaded) instead of the vendored v13 bundle; CSV is parsed natively. Same 5 MB / 2,000-row caps and review flow.
8. Inter is the vendored v13 woff2 (same file, same OFL note as v13's THIRD-PARTY-NOTICES.md).
9. The activity record stays a client-side hash chain with verify + CSV export — honest limit, same as v13.
10. Framework-driven differences (not behavior changes): form input survives navigation (React state instead of full re-render), dialogs are React-driven native `<dialog>` elements, charts run the same canvas drawing code in effects, the dashboard stagger runs the same timings via effect.
11. `file://` preview is dropped: Vite output needs `npm run dev` / `npm run preview` (PWA needs http(s) anyway).
