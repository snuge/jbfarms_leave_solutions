# Agent instructions — jbfarms_leave_solutions

## Session start: sync with the remote first

Before any other work in this repo, run:

1. `git fetch origin`
2. `git status -sb`, and compare local HEAD against `origin/main`.
3. If behind, bring the checkout current with `git pull --rebase origin main`
   (stash or commit local work first if the rebase asks for it).
4. Start editing only once the tree matches `origin/main`.

Why: several people and agents push straight to `main`, so a stale checkout is
the usual cause of working on the wrong version of the site.

## Repo facts

- `main` is the working branch. Push directly; no review or merge queue.
- Root app is V15 (Vite + React + TS): `npm install`, then `npm run dev`.
  Demo accounts use the default password in `src/lib/config.ts`, rotated on first login; do not paste credentials into docs.
- `archive/` holds frozen reference copies (`fileup1-2026-12-03`,
  `v14-2026-11-29`). Do not edit them in place.
- Never commit `node_modules`, `dist`, or zip files (covered by `.gitignore`).
- Full version history: `VERSIONS.md`.
- Builds and checks run on GitHub Actions (`.github/workflows/ci.yml`) on every
  push to `main`. Do not run `npm install`, `npm run build`, or the dev server
  on this machine unless the user asks; check results with
  `gh run list` and `gh run view` instead.
- Deploys (`.github/workflows/deploy.yml`) do NOT run on every push. A push
  deploys only when its commit message contains `[deploy]`. To release, commit
  with `[deploy]` in the message or trigger the workflow by hand
  (`gh workflow run deploy.yml`). Never add `[deploy]` unless the user asks
  for a release.

## Pull request review and merge gate

- When you open a new pull request, prompt a review by routing the PR URL and summary to a new thread or an existing PR-merging thread running on **Gemini 4 Neon (medium)** (`neon 4 medium`).
- The Neon 4 Medium reviewer inspects the diff, scores the PR out of 10 with concrete findings, and issues a merge verdict.
- **Merge threshold:** Merge any PR scored strictly above **8/10**.
- **Hold threshold:** Hold any PR scored **8/10 or below** and return specific fixes to the sending agent for revision and re-review.
