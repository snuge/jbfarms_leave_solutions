# JB Farms Leave Management migration plan (dedicated company email)

Use this runbook when the dedicated JB Farms project email (for example `it@jbfarms.ng` or `leave-ops@jbfarms.ng`) is ready and you want to move GitHub, Supabase, Vercel, and outbound email delivery under company ownership.

## Architecture principle: shared ownership, named logins

- Own **organizations, teams, billing, domains, and recovery** under the dedicated company inbox (ideally a Google Workspace or Microsoft 365 group with MFA enabled and recovery codes stored in a company password manager).
- Avoid sharing a single personal login across multiple people, especially on GitHub. Give the company inbox Owner/Billing control of the GitHub Organization, Supabase Organization, and Vercel Team, and invite each developer or IT admin under their own named 2FA account.

---

## Phase 1: Prepare the company inbox and domain access

1. Create the dedicated inbox or group (for example `leave-ops@jbfarms.ng`).
2. Enable MFA and save backup recovery codes in the company password manager.
3. Confirm access to DNS records for `jbfarms.ng` (needed for Vercel custom domain and Resend SPF/DKIM/DMARC verification).

---

## Phase 2: Move the repository to a company GitHub Organization

1. Create a GitHub Organization (for example `jbfarms-limited`) with billing and primary contact set to the company email.
2. Add your named developer account(s) as Organization Owners/Maintainers with 2FA enabled.
3. Transfer `snuge/jbfarms_leave_solutions` into the new organization (GitHub Settings -> General -> Danger Zone -> Transfer ownership).
4. Enable branch protection on `main` requiring the `build` workflow (`npm ci`, `npm run lint`, `npm test`, `npm run build`) to pass before merge.
5. Update local git remotes on developer machines:
   ```bash
   git remote set-url origin https://github.com/<new-org>/jbfarms_leave_solutions.git
   ```

---

## Phase 3: Provision the production Supabase project

All database schema, RLS policies, workflow RPCs, Storage buckets, Realtime publication, and Edge Functions are version-controlled under `supabase/`.

1. Create a **Supabase Organization** owned by the company email (invite individual admins as Members/Owners).
2. Create a new Supabase project in `eu-west-1` (for example `jbfarms-leave-prod`) with a strong generated database password saved in the password manager.
3. Push all SQL migrations from this repo using the Supavisor transaction pooler (port `6543`, IPv4-safe):
   ```bash
   supabase db push --db-url "postgresql://postgres.<NEW_REF>:<URL_ENCODED_DB_PW>@aws-1-eu-west-1.pooler.supabase.com:6543/postgres" --yes
   ```
4. Configure Edge Function secrets on the new Supabase project:
   ```bash
   supabase secrets set --project-ref <NEW_REF> \
     DEFAULT_STAFF_PASSWORD="<strong-initial-temp-password>" \
     RESEND_API_KEY="<resend-api-key>" \
     MAIL_FROM="JB Farms Leave <leave@jbfarms.ng>" \
     EMAIL_WEBHOOK_SECRET="<random-32-char-secret>"
   ```
5. Deploy both Edge Functions (`--no-verify-jwt` because each function validates caller JWTs or webhook secrets internally):
   ```bash
   supabase functions deploy manage-staff --project-ref <NEW_REF> --no-verify-jwt
   supabase functions deploy send-email --project-ref <NEW_REF> --no-verify-jwt
   ```
6. Wire the Supabase Database Webhook for automatic email delivery:
   - In Supabase Dashboard -> Database -> Webhooks -> Create webhook:
     - Table: `public.email_outbox`
     - Events: `INSERT`
     - Type: Supabase Edge Function (`send-email`)
     - HTTP Header: `x-webhook-secret: <EMAIL_WEBHOOK_SECRET>`
7. Bootstrap clean production reference data and the initial HR Manager (`JB1001`) + General Manager (`JB1002`) accounts (no demo staff or fake leaves):
   ```bash
   SUPABASE_URL="https://<NEW_REF>.supabase.co" \
   SUPABASE_SERVICE_ROLE_KEY="<NEW_SERVICE_ROLE_KEY>" \
   INIT_HR_NAME="<HR Manager Full Name>" \
   INIT_HR_EMAIL="<hr-email@jbfarms.ng>" \
   INIT_GM_NAME="<General Manager Full Name>" \
   INIT_GM_EMAIL="<gm-email@jbfarms.ng>" \
   INIT_TEMP_PASSWORD="<strong-initial-temp-password>" \
   node supabase/bootstrap-prod.mjs
   ```

---

## Phase 4: Configure outbound email (Resend or company SMTP)

1. Create a Resend account under the company email (or configure your existing mail provider).
2. Add and verify the `jbfarms.ng` domain (SPF, DKIM, and DMARC DNS records).
3. Put the production `RESEND_API_KEY` and `MAIL_FROM` (`JB Farms Leave <leave@jbfarms.ng>`) into Supabase Edge Function secrets (Step 3.4).
4. Verify delivery from the HR Manager account in **Settings -> Email delivery queue** by clicking **Process queue** after submitting a test leave.

---

## Phase 5: Move Vercel hosting and CI deploy secrets

1. Create a **Vercel Team** owned by the company email and connect it to the company GitHub Organization.
2. Import `jbfarms_leave_solutions` as the production Vercel project (for example `jbfarms-leave`).
3. Set these two public Environment Variables in Vercel Project Settings (Production and Preview):
   - `VITE_SUPABASE_URL` = `https://<NEW_REF>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `<NEW_ANON_KEY>`
4. Attach your custom domain (for example `leave.jbfarms.ng`) in Vercel Domains and add the DNS record.
5. Update GitHub Actions repository secrets (`Settings -> Secrets and variables -> Actions`) so `.github/workflows/deploy.yml` targets the new Vercel Team/Project:
   - `VERCEL_TOKEN`
   - `VERCEL_ORG_ID`
   - `VERCEL_PROJECT_ID`

---

## Phase 6: Final pre-launch security lockdown and staff onboarding

1. In [src/lib/config.ts](../src/lib/config.ts), flip `ENABLE_QUICK_SIGN_IN = false` and merge to `main`:
   - Removes the temporary 6-role Quick Sign-In panel from the sign-in screen.
   - Re-enables mandatory first-login password rotation (`must_change_password`) for every new account.
2. Trigger a production release (`gh workflow run deploy.yml --ref main`) and verify the live bundle points to `<NEW_REF>.supabase.co`.
3. Sign in as `JB1001` (HR Manager) and `JB1002` (General Manager), rotate both passwords immediately, and review **Settings -> Organisation policy & leave letter** (office address, signatory name/title, annual notice days).
4. Import the real JB Farms staff roster via **Employees -> Import** (Excel/CSV template) and add any remaining current-year public holidays on **Public Holidays**.
5. Archive or delete the old staging Supabase project (`omrcetjirquegnwqrnfb`) and preview Vercel project (`ofonime/jbfarms-leave-preview`) once real staff are live and verified.

---

## Verification checklist before go-live

- [ ] `ENABLE_QUICK_SIGN_IN` is `false` on `main`.
- [ ] First-time sign-in locks to Settings until the password is changed.
- [ ] Submitting a leave as an Employee routes to Supervisor -> Manager -> HR Manager and creates a `sent` row in `email_outbox`.
- [ ] Supporting document uploads open via signed URL for owner/approver/HR and are denied to unrelated departments.
- [ ] Approved leave letter renders the JB Farms logo, signatory, relief officer (if selected), and prints cleanly to PDF.
- [ ] **Settings -> Verify integrity** reports the SHA-256 audit ledger chain intact.
