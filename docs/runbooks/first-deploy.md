# First deploy: the steps only the build lead can do

**Sources:** 14 §6; 06 TM-28, AZ-88, AZ-114; 07 §9.7, §9.8, §10.2, §11.5, §11.7, §12.2; 08 §13.2; D17, D60, D63, D65, D69, D70.
**What this page is:** steps only. Values never go in this file, in the repository or in a chat: not IDs, keys, tokens, addresses or names.
Every name in angle brackets is a placeholder.

## Rules that apply to every step

1. **Two separate company-owned accounts.** Staging and production each get their own Cloudflare account, Google OAuth client and secrets (06 TM-28, AZ-114; D17).
2. **Synthetic data only outside production** (AZ-88).
3. **Production credentials never go on a laptop** (07 §11.7).
   - Production is set up in the Cloudflare dashboard.
   - `wrangler login` is only ever used with the **staging** account. Run `wrangler logout` when done.
4. **Deploys and remote migrations run only from CI** (D70, AZ-88). Nobody runs `wrangler deploy` or `wrangler d1 migrations apply --remote` by hand.
5. **Secrets go to two places only:** GitHub environment secrets and Worker secrets (07 §9.7). Values that are not secret are GitHub variables, or go in `wrangler.toml` through a reviewed pull request.

## 1. Cloudflare accounts

1. **Production account.** Use the company's Cloudflare account on the free plan. Give it two members only, the Tech lead and a named deputy, with two-factor sign-in (07 §11.7).
2. **Staging account.** Create a separate free Cloudflare account. The build team are its members.
3. **Databases.** In each account, create the D1 database that `apps/pms-web/wrangler.toml` names: `pms-staging` in staging and `pms-prod` in production.
   - 08 §13.2 calls the production database `pms`. The toml is what the workflows use.
4. **Database IDs.** Send each database ID to AG-00, the owner of the `wrangler.toml` files, to replace the zero placeholders.
   - Both tomls need them: `pms-jobs` binds the same databases.
   - AZ-114 also asks CI to fail if a production ID appears in non-production configuration. Today both IDs sit in one file, under separate `[env]` blocks. AG-00 settles this.
5. **API tokens** (07 §12.2). Scope each token to one account with the least permissions. Rotate every 90 days.

   | Token | Account | Permissions | Goes to |
   |---|---|---|---|
   | Staging deploy | staging | Workers Scripts Edit, D1 Edit | GitHub environment `staging`, secret `CLOUDFLARE_API_TOKEN` |
   | Production deploy | production | Workers Scripts Edit, D1 Edit | GitHub environment `production`, secret `CLOUDFLARE_API_TOKEN` |
   | Production export | production | D1 Read, or D1 Edit if export needs it (WI-AR-34) | GitHub environment `backup`, secret `CLOUDFLARE_API_TOKEN` |
   | Analytics | production | Account Analytics Read | `pms-jobs` Worker secret `CF_ANALYTICS_TOKEN` (step 4) |

6. **R2 (D65).** Subscribe to R2 through Cloudflare's checkout in the staging account first, then in production. The bucket and its binding come with T-047. Nothing in the app uses R2 yet.

## 2. Google

All of this lives in the one company-owned Google Cloud project with no billing account (07 §10.2).

1. **Sign-in clients (AZ-06, AZ-114).** Create two OAuth clients, of type Web application and Internal: one for staging, one for production.
   - **Redirect address:** each client's is its environment's `APP_ORIGIN` plus the callback path that WI-LL-08 defines.
   - **Client ID:** goes to `OIDC_CLIENT_ID` in `apps/pms-web/wrangler.toml` through AG-00. It is public.
   - **Client secret:** goes to the Worker secret `OIDC_CLIENT_SECRET` (step 4).
2. **The sending mailbox (D63).** This step is done with the HR sponsor.
   - Create the no-reply mailbox and a second Internal OAuth client.
   - Consent once, signed in as the mailbox, to `gmail.send` only.
   - The client ID, client secret and refresh token go to the `pms-jobs` Worker secrets `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and `GMAIL_REFRESH_TOKEN`.
   - Staging runs with `MAIL_MODE = "capture"` (08 §13.2), so only production needs these.
3. **The backup upload identity (D69).** First answer 08 Handback (e) question 14 with the Workspace admins. The steps below follow 07 §9.8's proposal.
   1. Create a Shared Drive used only for backups, with a folder in it. The folder's ID goes to the `backup` variable `BACKUP_DRIVE_FOLDER_ID`.
   2. Create a service account with no project roles. Its address goes to the `backup` variable `BACKUP_SERVICE_ACCOUNT`.
   3. Add the service account to the Shared Drive.
      - It must be able to delete its own files permanently, not just move them to the trash.
      - Which Shared Drive role allows that under the `drive.file` scope is *unverified*.
   4. Create a Workload Identity pool and a GitHub provider.
      - Limit the provider to this repository and to runs in the `backup` environment.
      - Let it impersonate only that service account.
      - The provider's resource name goes to the `backup` variable `GCP_WORKLOAD_IDENTITY_PROVIDER`.

## 3. The backup key (D69, 07 §9.8)

1. The two key custodians generate an age key pair offline with `age-keygen`.
2. Keep the private key offline, with each custodian. Never put it in GitHub, the repository, a Worker or a laptop that holds staging credentials.
3. The public key goes to the `backup` variable `BACKUP_AGE_RECIPIENT`.

## 4. Worker secrets

Generate each value as 08 §12.1 specifies. Never reuse a staging value in production.

| Worker | Secrets |
|---|---|
| `pms-web` | `CONTENT_KEK_V1`, `OIDC_CLIENT_SECRET`, `COOKIE_KEY`, `SESSION_PEPPER` |
| `pms-jobs` | `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `CF_ANALYTICS_TOKEN` |

- **Staging:** log in to the staging account. Run `wrangler secret put <NAME> --env staging --config apps/pms-web/wrangler.toml` for `pms-web`. For `pms-jobs`, use `apps/pms-jobs/wrangler.toml`. Then run `wrangler logout`.
- **Staging's content key in GitHub:** the repository secret `STAGING_CONTENT_KEK_V1` holds the same value as staging's `CONTENT_KEK_V1`, so `seed-staging` can seal the synthetic records. Set both from one generated value, so it never appears on screen or in a file.
- **Staging only: `PERSONA_ACCESS_CODE`** for `pms-web`, the access code for persona sign-in (WI-LL-55, 08 §A4.1a). Generate it like the others, at least 32 random bytes, and give it to the build team only. It must be at least 32 characters: a shorter one is served but refuses every sign-in with a 500, and `deploy-staging` now fails on it with that message. Never set it on production: `deploy-prod` stops if production's `pms-web` has it.
- **Production:** set them in the Cloudflare dashboard, under each Worker's settings, Variables and Secrets. Do this after its first CI deploy has created the Worker.

## 5. GitHub

1. **Create the repository**, private, in the company's organisation. Push `main` from the local repository.
2. **Branch protection on `main`** (a private repository needs GitHub Team for this; T-051):
   - two-person review;
   - required checks: ci's `check` and `secrets` jobs, and the e2e job once AG-00 adds it;
   - CODEOWNERS for `access`, `crypto`, `audit`, the `wrangler` files and migrations (07 §11.5).
3. **Environments:**

   | Environment | Protection | Secrets | Variables |
   |---|---|---|---|
   | `staging` | deployments from `main` only | `CLOUDFLARE_API_TOKEN` | `CLOUDFLARE_ACCOUNT_ID`, `APP_ORIGIN` |
   | `production` | required reviewers: Tech lead or deputy; deployments from `v*` tags only | `CLOUDFLARE_API_TOKEN` | `CLOUDFLARE_ACCOUNT_ID`, `APP_ORIGIN` |
   | `backup` | deployments from `main` only; no reviewers (it runs on a schedule) | `CLOUDFLARE_API_TOKEN` | `CLOUDFLARE_ACCOUNT_ID`, `BACKUP_AGE_RECIPIENT`, `BACKUP_DRIVE_FOLDER_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `BACKUP_SERVICE_ACCOUNT` |

   - **`APP_ORIGIN`:** the Worker's `workers.dev` address in that account (D60), the same value as `APP_ORIGIN` in `wrangler.toml`.
   - **Repository variable `HEALTHCHECK_URL`:** leave it unset until go-live (section 7).
   - **Repository variable `STAGING_DEPLOY`:** set it to `on` once the staging token is stored. Any other value pauses staging deploys.
   - **Plans (GitHub's documentation, checked 5 Dec 2026).** On GitHub Free, a private repository has no environments, environment secrets or deployment-branch rules. Required reviewers on a private repository need GitHub Enterprise, even on Team. Until the organisation moves to Team (T-051), the staging secret and variables are repository-level, and nothing for production or backup is stored. T-051 also decides what replaces required reviewers for production.
4. **Pin actions.** Every workflow pins its actions to commit SHAs, and `ci.yml` checks the gitleaks download against its published SHA-256.

## 6. First staging deploy

1. Merge to `main`. `ci` runs, then `deploy-staging` deploys the same commit:
   - it builds the SPA in staging mode and checks that the build has the persona picker and the staging banner;
   - it applies migrations to `pms-staging`;
   - it deploys `pms-web-staging` and `pms-jobs-staging`;
   - it runs the @smoke journey.
2. Read the run's summary. It lists both Worker version IDs and the bundle hashes.
3. Run `seed-staging` once (Actions, seed-staging, Run workflow). It applies the migrations, then the synthetic seed. Run it again only after staging's database is recreated.
   - **Staging already has an older seed or a real sign-in:** the seed's guards refuse the run, so use the wipe. Run `seed-staging` with the input `wipe` set to `wipe staging`. It empties `pms-staging` (every table, trigger and view), then migrates and seeds a fresh database, and finishes by checking that a review cycle in calibration has reviews.
   - **Undo:** the run's summary records the D1 Time Travel bookmark from just before the wipe, with the restore command.
   - **Order:** sign in to staging as the admin only after the run has finished. A sign-in before the seed puts a real person in the database and the guard trips again.
   - The wipe never touches `pms-prod`, and its summary shows people counts by `created_via`, never names or emails.
4. Open `APP_ORIGIN` for staging. Every page shows the staging banner. Sign in as a persona with the access code (08 §A4.1a), or with a build-team Google account once staging's OAuth client exists. Only synthetic data is loaded (08 §13.3).

### The owner's demo history (staging only)

The staging seed fills the synthetic personas. The admin who signs in with their own Google account is not one of them: the app creates their account at their first sign-in (`BOOTSTRAP_ADMIN_EMAIL`), so their Home, Goals, Targets, 1:1s, Feedback, Reviews and My team start empty. `seed-staging-owner` gives that account a synthetic history without a wipe, so it does not sign them out.

1. Sign in to staging once as the admin, so that the account exists. (After a `seed-staging` wipe, run the seed first and sign in after it, as in step 3 above.)
2. Actions, `seed-staging-owner`, Run workflow, with the input `confirm` set to `attach owner demo`. It needs `STAGING_DEPLOY` on and `STAGING_CONTENT_KEK_V1`, like `seed-staging`.
3. Reload staging. The run's summary lists the restore point, the staging seed's as-of day and the counts.

What the owner sees. Their account becomes an HR admin who manages a small team in a new synthetic department, "Employee Experience": a head above them, four reports and a peer, all new synthetic people (nobody who exists is moved, and no persona gains a report). They get goals and key results for Q2, Q3 (closed) and Q4 2026 (in progress, one at risk, drafts waiting), targets with monthly entries (one behind pace), 1:1s with each report and with their head (past ones with notes and action items, upcoming ones on weekdays), a released 360 about them, requests to answer, notes given and received, the published review of the closed H1 2026 cycle, and this half's reviews for their four reports (two waiting for their assessment). It is dated from the staging seed's own as-of day, which the run reads from the database, so the owner's figures agree with the personas'.

What the run does and does not do:

- **Who is the owner.** Found inside the database when the files run, as the person holding an `hr_admin` grant approved for the reason `bootstrap_admin`, which only the sign-in creates (the seed's own bootstrap people have no such approval). No address, name or id is in the repository, the files or the log. The log and summary hold dates and counts only. If the admin list names several addresses that have signed in, each one (up to three) gets a team of its own, in the order their accounts were made.
- **Changes to the owner's own row only:** the department and designation are filled if empty, and the joining date is moved back from the sign-in day to 6 January 2025, so that Q2 reads as theirs. Their name and address are never changed. Everything else is new rows.
- **Idempotent.** Every row is insert-if-absent and keyed, not dated: running again with the same as-of day writes nothing. (A run on a later day than the seed's would still use the seed's as-of day, because it is read from the database.)
- **Staging only.** The job runs against `pms-staging` with `--env staging`, `db/tools/seed-owner.mjs` refuses any other environment or database, and the files abort on any database that does not hold the base seed's rows (production never does), and when no owner has signed in yet.
- **Side effect:** the owner's four reports are in this half's review cycle, so company-wide counts on Calibration and Insights (people, reviews, goals, feedback) rise by what the team adds, for every admin.
- **To undo:** run `seed-staging` with `wipe` set to `wipe staging` (the owner signs in again after it, then runs this again), or restore the Time Travel bookmark in the run's summary.

## 7. First production release (only once every T-049 condition is met)

1. Tag a commit on `main` that is already live on staging: `git tag v<x.y.z>`, then push the tag.
2. `deploy-prod` checks three things before it asks for approval: the commit is on `main`, it passed `ci`, and it was deployed to staging. The Tech lead or deputy then approves in the `production` environment, or through the replacement T-051 decides (section 5's note on plans).
3. Read the summary:
   - the versions that were live before;
   - the Time Travel bookmark;
   - the new version IDs.
4. Set the production Worker secrets (section 4) if this was the Worker's first deploy, then re-run the smoke journey with a fresh run.
5. Bootstrap the first System admin and HR admin with `bootstrap.yml` (08 §13.4, AZ-04). This workflow is not written yet.
6. Set the repository variable `HEALTHCHECK_URL` to production's `/healthz` once it reports API-006's fields.
   - Decide the cadence first. 08 §9.7 says every 15 minutes, but that alone is over 07 §12.2's Actions budget. See the note in `healthcheck.yml`.
   - Then add that cadence as the `schedule` in `healthcheck.yml`, through a reviewed pull request.
7. Set the repository variable `PRODUCTION_LIVE` to `on`, so that `d1-backup` runs. Check that the next morning's run succeeded. Then run the first restore drill (`restore-drill.md`).
