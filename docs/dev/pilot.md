# The KPI-and-feedback pilot (pilot branch only; never merged into main)

A separate, simple site on the same codebase: managers assign written KPIs, people add their own, each month the person
writes a note (a comment, no level) and the manager rates each KPI on four labels; self feedback runs beside it. Decisions P1 to P8 are in the
owner's pilot plan; this page is for people changing the code.

## The scope flag

| Layer | Flag | Default | Where |
|---|---|---|---|
| Worker | binding `PRODUCT` | absent or empty: the full product | `apps/pms-web/src/routes.ts` (`productOf`, `routeTable`), `app.ts` |
| Browser | build variable `VITE_PRODUCT=pilot` | the full product | `spa/routing/product.ts`, `spa/router.tsx` (`routeTreeFor`), `spa/routing/nav.ts` |

- `PRODUCT = "pilot"` serves health, `/auth/*`, the session, an allowlist of the workspace (`PILOT_WORKSPACE_ENDPOINTS` in
  `modules/workspace/index.ts`: org, preferences, view-as, people) and the pilot's own endpoints. Every other API, and the
  check-in routes, answer 404 like an unknown path.
- Any other value fails closed: every `/api/*` request answers 500 and the log says `config.product_unknown`.
- With no flag the table is exactly the full product's, and the pilot's endpoints answer 404.
- A workspace module added later is **not** on the pilot until it is named in `PILOT_WORKSPACE_ENDPOINTS`.

## Where things are

| What | Where |
|---|---|
| Tables | `db/schema/pilot.ts` (migrations 0006 and 0007): `pilot_kpi`, `pilot_kpi_month`, `pilot_self_feedback`. Each has `version`: every UPDATE sets `version = version + 1` |
| Contracts | `packages/contracts/api/pilot.ts`: API-370 to API-377 (KPIs), API-414 (a person's own team and whom they report to, so a manager above goes down the line read-only), API-380 to API-389 (self feedback and its questions), paths under `/api/v1/pilot` |
| Server | `modules/pilot/` (not a package: `apps/pms-web` imports `modules/pilot/index.ts` by path); `kpis/` and `self-feedback/` |
| Screens | `spa/areas/kpis` (My KPIs), `spa/areas/pilot-team` (My team, `/team/$personId`), `spa/areas/self-feedback`, and People (the full product's) |
| Levels | `PILOT_LEVELS` in the contracts: Not started, Off track, On track, Beyond expectations (changed 21 Dec from Good, Better, Best, Outstanding). Only the manager gives one; the person gives none, so `self_level` (migrations 0010 and 0011 relaxed its checks) is legacy and new writes leave it NULL. The database stores 1 to 4; no number is shown |

Writes are POSTs to sub-paths (`/update`, `/delete`, `/note`, `/rating`), as in the workspace: the registry serves GET and POST only. The
optimistic version is a `version` in an update's body.

## Running it locally

`VITE_PRODUCT=pilot npm run build -- --mode staging`, then `wrangler dev --config apps/pms-web/wrangler.pilot.toml --local --var PRODUCT:pilot`
with local secrets and a local database (`wrangler d1 migrations apply DB --local --config apps/pms-web/wrangler.pilot.toml`). Never `--remote`.

## Periods (decision P9)

- A KPI has a period: monthly, quarterly, half-yearly or yearly. The person writes a note every month whatever it is; the manager rates once for each
  period (`pilot_kpi_rating`, keyed by KPI and period id: `YYYY-MM`, `YYYY-Qn`, `YYYY-Hn`, `YYYY`). A period can be rated from the first day of its last
  month to the end of the month after it ends. All of that arithmetic is `packages/contracts/api/pilot-periods.ts` (tested), and the calendar is one constant,
  `PILOT_YEAR_START_MONTH = 1`.
- A department's default period is `pilot_department_period` (an admin sets it in People, Departments: API-378 and API-379); a new KPI starts with its
  person's department's, or monthly, unless its creator chooses another. Existing KPIs keep their period.
- Check-in cadence (P12): a KPI also has a check-in cadence, `monthly`, `bimonthly` (every 2 months) or `quarterly` (`pilot_kpi.checkin`; a department's default is
  `pilot_department_period.checkin`, set beside the period). Blocks count from the year start like quarters; the due month is a block's last, and a check-in written in
  any month of the block counts for it, until the end of the month after the due month. The one rule for what is owed is `checkinsOwed` in `pilot-periods.ts`: My team
  (API-377: `checkinsDue`, `checkinsWritten`), the KPI table and drawer, and the reminders all call it. A check-in outside a due month is allowed and never asked for.
- A cadence applies from the IST month it is set in (review R3): `pilot_kpi.checkin_from` (`YYYY-MM`, migration 0018) is set when a KPI is made and whenever
  API-373 changes its cadence; NULL (a KPI made before 0018) is the month the KPI was made. `checkinSince` turns it into the `since` that `checkinsOwed` takes,
  and the contracts send it as `PilotKpi.checkinFrom`. A block that began before it is never owed, so a KPI made, or given a new cadence, part way through a
  block is first asked for at the end of its next whole block. Accepted simplification: when the cadence changes, a block the OLD cadence still owed is
  dropped (its open reminder settles at once, API-373 settling as API-375 does) rather than carried over. A rating period change is not covered.
- Migrations 0006 and 0007 are applied to the remote pilot database: never edit them. 0008 and 0009 are the periods.

## Scheduled reminders (P12)

- `wrangler.pilot.toml` has one cron, every 15 minutes; `apps/pms-web/src/index.ts` runs `runScheduled` (`modules/pilot/notify/scheduled.ts`) only where
  PRODUCT is `pilot`. Every run flushes the email outbox. On a working day (Monday to Friday) from 09:00 to before 19:00 IST it also settles reminders
  whose condition cleared and makes the day's (`reminders.ts`); the first run from 09:00 each day deletes items older than 90 days that are done or read
  (an open item, and the item of a self feedback request still open, stay).
- Who owes what is `checkinsOwed` and `ratingOwed` (`pilot-periods.ts`); `reminders.ts` only adds when a reminder starts (`dates.ts`): a check-in
  from the 25th of its due month, a rating from the 1st of the month after the period; a last call 5 days before the deadline (a weekend date moves to the
  Friday before). A reminder is made by ANY working-day run on or after its date while it is unmet and the deadline has not passed, so a weekend date waits
  for Monday and a missed run is made up. One item per (manager, rating period) and per (person, check-in due month); the dedupe key keeps repeats harmless.
  An item settled whose condition is unmet again before its deadline (a KPI reopened, a report moved in) is opened again, unread, and emailed again; an open
  item's count is kept to the data by every run and settle. An item and its email are written in one batch (both or neither), and the run writes in batches
  of 40 items within a per-run query budget (`JOB_CHUNK_LIMITS`): what is left is made by the next run.
- Writes settle what they cleared at once: API-375 (check-in), API-376 (rating), API-373 (close, reopen, period or cadence change) and API-374 (delete). A
  reporting line that moves cancels the old manager's open self feedback request and, in the same batch, settles its inbox item and suppresses its unsent
  email. As a net, every settle run marks done the item of a request that is no longer open, and makes the missing item of an open one (no email; migration
  0018 did the same once for the requests open before the inbox existed).
- API-411 (admin, never in production) runs the same settle, make and outbox flush for today, for the demo and the email panel: locally nothing fires the cron.
- The seed writes a few inbox items per demo manager and member with the real dedupe keys, and varied check-in cadences; reseeding clears `pilot_notification`.

## Self feedback questions (decision P10)

- The questions are data, not constants. `pilot_sf_question` (migrations 0014 and 0015) holds a **company set** (`department_id` NULL; the migration inserts
  the original three with fixed ids, `PILOT_SF_LEGACY_QUESTIONS`) and optional **department sets**. A person answers their department's set when it has at
  least one active question, otherwise the company's (`questionsOf` in `modules/pilot/self-feedback/model.ts`). API-380 returns that set as `questions`.
- Admins only (everyone else FORBIDDEN), in `modules/pilot/self-feedback/questions.ts`, each write audited as `workspace.setting` on `pilot_sf_question`
  (basis `admin`): API-386 lists the sets; API-387 adds at the end; API-388 edits the text, moves one place, or deletes (archives; rows are never removed),
  with the row's `version`; API-389 switches a department to its own set (a copy of the company's) or back (its own are archived).
- Refusals are 409 with `details.reason`: `uses_company_questions` (adding to a department that has no set of its own), `too_many_questions` (ten active
  at most), `last_question` (a set keeps one), `has_own_questions` (a second switch to own). A stale version is CONFLICT_STALE.
- **Answers keep the question.** API-381 takes `answers: [{ questionId, answer }]` and must cover exactly the person's current questions, each once;
  otherwise 409 `questions_changed` (the screen says "The questions changed. Reload to see the new ones." and reloads). What is sealed in
  `answers_ct` is `[{ questionId, question, answer }]` with the text at that moment, so editing or deleting a question never changes past feedback.
  Rows sealed before P10 hold the old object `{ wentWell, hard, grow }`: they read as the array with the original texts and the company set's ids
  (`readAnswers`). Old rows are not rewritten.
- The seed gives Product its own four questions; Tech and Marketing use the company set.

## Who reads written content (owner, 30 Dec 2026)

**HR admins read all written content in the pilot; every read beyond the person and their direct manager is logged.** Written content
is what is sealed (`*_ct`): self feedback answers, request notes and replies; KPI descriptions, check-in notes and rating comments.

- `modules/pilot/read-log.ts` is the one rule. A handler that answers with opened content (API-370, 371, 380, 382) calls
  `logContentRead` first: a failure to record fails the request.
- One `pilot.content.view` event in `audit_event` for each reader, subject, kind (`pilot_self_feedback`, `pilot_kpi_description`,
  `pilot_kpi_note`, `pilot_kpi_rating`) and IST day. The resource id is the subject's person id, so new content the same day adds no
  event. Nothing is logged when the answer carries no written content.
- `basis`: `view_as` (the reader is the admin, never the person viewed as; only the admin's own content is not logged), else
  `chain` (a manager above the direct manager, HR admin or not), else `admin`.
- The screens say who can read what a person writes: their manager, the people above them and HR admins.

## Deploying and the demo data

- Every push to the `pilot` branch runs ci's gates, then deploys pms-pilot (`.github/workflows/deploy-pilot.yml`). Never tag the
  pilot branch: a `v*` tag deploys production.
- The demo data loads after a deploy only when the pushed commit's message contains `[seed pilot]`, and the database is wiped
  first only when it also contains `[wipe pilot]` (with a Time Travel restore point in the run's summary). A workflow can be
  started by hand only from the default branch, and nothing of the pilot goes there, so the commit message is the switch.
- `[seed pilot]` alone is safe only on a database nobody has changed. Its inserts are guarded by key, so a row the app deleted would
  come back. The two rows that used to (the demo's manager override, and a position assignment) carry a further condition, but reloading
  the demo on a database that people have used means `[wipe pilot]` as well.
- Org tree: a reporting line the tree moves (joining a pod, a new pod head, a pod removed, a new department head picking up the
  unassigned) stamps a `manager` override with the reason `Placed by the org tree`, so Keka's manager no longer wins for that person. It
  is not a pin: the next pod change still moves them. A manager set by hand (any other reason) is a pin the tree leaves alone.

## Identity (owner, 29 Dec 2026)

- `person.id` (a hidden UUID) is what every table references.
- **PMS employee ID** (`person.pms_employee_id`, `PMS-90001`: the pilot is a trial (owner, 30 Dec), so it gives out only the reserved block PMS-90001 to PMS-99999, and the full product counts from PMS-00001 without meeting it; the counter refuses to leave the block): the ID people see. The database gives it
  to every new row, whichever way the person arrives (migration 0019: `trg_person_pms_employee_id_assign` takes the next number from the
  one-row `pms_employee_counter`, in the same batch as the insert), so a new person's row is at version 2. It cannot be changed
  (`trg_person_pms_employee_id_fixed`) and the counter only goes up, so none is used twice. It is never accepted from a client.
- **Company code** ("GKL ID": GKL-, GKH-, DVL-, INT-, CN-): Keka's `employeeNumber`, in `person.employee_number` (unique, optional). HR
  admins can type or correct it when adding or editing a person, or give it as a sixth column of a bulk file.
- Both are admin-only where others are listed: the People admin table, a person's admin details and the admin search.
- Each signed-in person also sees their own PMS employee ID (not the company code) under their name in the account menu:
  `Session.person.pmsEmployeeId` (API-005). Under view-as it is the viewed person's, which the admin may see anyway.
- The PMS depends on no other platform; Keka and Google are connections.

### No company address, sign-in problems and the reset (owner, 30 Dec 2026)

A company address is one on an `ALLOWED_HD` domain (`hasCompanyAddress`; `synthetic.example` too outside production).

- **They exist and cannot sign in.** The pilot's creators (Keka import and webhook, hand add, bulk upload) keep any well-formed, unique
  address; a missing one is still refused. Such a person is on the tree, can manage people and hold KPIs others see. Sign-in refuses them: the token's address must be on
  an `ALLOWED_HD` domain as well as its `hd` (the organisation, which need not be the address's domain). They do not count as
  the admin who must remain (`last_admin`), and the people search matches their address for HR admins only. The full product still refuses the address, and so does the bootstrap admin.
- **No mail to them.** Invitations (`sendInvitation`) and notification email (`flushOutbox`) both ask `hasCompanyAddress`; the outbox row is
  `suppressed` with `no_company_address`. In-app notifications happen as for anyone.
- **The address can be changed until the first sign-in** (API-306 `workEmail`, pilot only): no Google account bound now or before
  (`identity_link.google_sub`, `bound_at`, state) and no accepted invitation. Lower-cased, unique, audited.
- **Refused sign-ins of known people** (`email_mismatch`, `link_not_active`, `identity_ambiguous`, `link_missing`) are kept in
  `pilot_signin_problem`, one per person and reason with the latest time, until they next sign in or an admin resets them. An unknown
  address is never stored.
- **Reset Google sign-in** (API-417, HR admins, not while viewing as someone): the link goes back to unbound and their sessions end, so
  the next sign-in with their work address binds that account. A disabled link is never reopened. `bound_at` stays, so the address stays
  fixed. It does not help `email_mismatch` (a Google address
  renamed after first sign-in): it is not offered when that is the only open problem, a reset keeps that item, and the remedy
  is a Google Workspace admin changing the address back.
- **Who sees it.** HR admins only: one "Needs a look" notice on People (API-415 and API-416; a section per kind) and the lines in a
  person's details. On staging, masked `example.test` people count as having no company address.

### Keka matching (owner, 29 Dec 2026)

`modules/pilot/org/keka-match.ts` is the one place the rules are written; the preview (API-403), the import (API-413) and the webhook use it.
For each in-scope Keka employee with Keka id K, company code C (may be empty) and work email M:

1. **Already linked** (`hr_system_id = K`): C fills an empty code if free; a different code is `company_code_differs`; a code someone else
   holds is `company_code_taken`; an M that is not their work email is `email_differs` (the PMS owns the sign-in address).
2. **Email matches** someone with no Keka id (on a company domain or not): linked when they have no code (C fills it, unless taken) or the
   same code; a different code holds them (`email_matches_code_differs`); linked to another Keka id is refused (`email_linked_elsewhere`).
3. **Only the code matches**: held (`code_matches_email_differs`), nothing linked or created.
4. **No match**: a new person with C and K, and a PMS employee ID.
5. **No code in Keka**: as above, flagged `no_company_code_in_keka`.

An address outside the company domains matches and creates like any other (rules 2 and 4), and adds the report-only
`no_company_address` (for someone already linked, when their address here is off the domains). Nobody is held for it.

Open cases are kept in `pilot_keka_mismatch` (one per Keka employee and kind). An import or webhook writes only what changed, clears what
it no longer finds (an import that ran to the end clears people it no longer brings in), and an admin correcting a company code clears what
that fixes. Only HR admins see them (API-415: a notice on People admin and on the person's details). **A mismatch changes nothing about what
anyone can do**: no suspension, no deactivation of a held person, no change to sign-in, KPIs or notifications.

**Persona codes.** `SYN-<letter><3 digits>` and `MAPPED-…` are the codes staging's personas sign in by. No hand add, edit or Keka write
may give one (`company_code_reserved`); only the seed writes them.

**The whole line.** Besides the members, everyone above a member by Keka's `reportsTo` who is Working is brought in, to the top, managers
first; a loop is cut and flagged `manager_cycle`. The webhook applies events of those already here with reports; a newly appointed manager
above the teams who is not here yet arrives with the next import.

## Staging with real people from Keka

In place of the synthetic employees. The markers go in the message of the commit pushed to `pilot`.

1. `[wipe pilot]` with `[seed pilot admins]`: the company, settings and the five HR and leadership personas only (`db/tools/seed.mjs --admins-only`).
2. Open Keka to the admin's run, in this order. Keka is off while persona sign-in is on (`kekaOffForPersona`), and staging keeps
   persona sign-in, so this is the owner's call: while it is open, anyone with the shared access code can sign in as the admin
   persona and read or import real employees. Do not leave it set.
   1. Set the four `KEKA_*` API secrets (not `KEKA_WEBHOOK_KEY`: the webhook stays unmounted either way).
   2. `wrangler secret put KEKA_ON_WITH_PERSONA --config apps/pms-web/wrangler.pilot.toml`, value exactly `import-only`.
   3. Sign in as the pilot admin. On People, Org tree: Check Keka, tick the departments, Save, Check again, Import. Keka allows
      50 requests a minute and each check or import is about 20, so wait a minute if it says Keka couldn't be read.
   4. `wrangler secret delete KEKA_ON_WITH_PERSONA --config apps/pms-web/wrangler.pilot.toml`.
3. `node tools/pilot-staging-generic-names.mjs --apply`: staging shows no names from Keka (owner, 28 Dec). Every Keka-linked person becomes
   "<Team> Head", "<Team> Manager NN" or "<Team> Member NN" (outside managers "Manager NN") with an `example.test` address no mail reaches.
   A later import matches by Keka id and changes only department and manager, so names stay; rerun this after each import for newcomers.
   The same run replaces every Keka-linked person's company code with `STG-0001`, `STG-0002`, ... (kept on a rerun; PMS employee IDs are
   not masked) and empties the Keka mismatch list, which holds Keka's names, codes and addresses. On a build with persona sign-in, a
   later check or import reports nothing that differs for a masked person (a linked person with an `example.test` address), fills no
   company code for them and stores none of Keka's values.
   Without `--apply` it prints counts only.
4. `node tools/pilot-staging-personas.mjs --put`: points the personas at imported people (secret `PERSONA_EMAILS`, staging only). Run it
   after step 3, since it finds people by address. Once anyone is mapped, the picker lists only the mapped slots and the five admin personas.
5. `node tools/pilot-demo-kpis.mjs --out <file.sql>`, then apply the file with `wrangler d1 execute DB --remote`: demo KPIs and check-ins only.
   It refuses a database without the seeded admin personas, and needs the pilot's `CONTENT_KEK_V1`.

Never run `[seed pilot]` on a staging holding real people: its guard refuses them.

## Production pilot (`pms-pilot-prod`), Org tree, and Keka webhook (20 Dec 2026)

- **`pms-pilot` = staging/demo; `pms-pilot-prod` = clean production.** `apps/pms-web/wrangler.pilot-prod.toml` and
  `.github/workflows/deploy-pilot-prod.yml` live only on branch `pilot-prod` (not on `pilot`) (triggered on `pilot-prod` branch or manual dispatch) build with
  `VITE_PRODUCT=pilot npm run build -- --mode production`, verify no `PERSONA_ACCESS_CODE`, apply forward-only migrations
  with **zero seed data**, and attach a dedicated custom hostname via `APP_HOST`.
- **Org tree, pods, configurable department-level positions, manual overrides, and slash-and-reparent (`API-390`–`API-402`):**
  - Migrations `0012_pilot_org_tree.sql` and `0013_version_triggers.sql` add `pilot_position`, `pilot_position_assignment`,
    `pilot_org_override`, and `pilot_keka_event`.
  - `modules/workspace/people/slash.ts` (`buildSlashPlan`) is the single source of truth, read once and written in one batch with its
    in-transaction guards (CONFLICT_STALE when a rival write changed what it was read from): slashing someone shifts their reports (anyone
    not exited) up to the first **active** person above them and rebuilds `org_ancestor` set-wise; slashing a Department Head (or someone
    with nobody above) makes the reports **unassigned**; open `org_unit_head` rows are cleared. It runs on the pilot only
    (`PRODUCT = "pilot"`): the full product's Deactivate leaves lines as they were. Wired into `deactivate()` (API-308), `API-399`
    (which calls `deactivate()`'s statements: last-admin guard, audit, sessions ended) and the Keka exit event. `API-401` and `API-402`
    are the dry runs (slash of a person, removal of a pod) from the same plans.
  - Pod head = the pod's manager (M8): setting a head moves the members' reporting lines to the head (a manager pinned by hand and anyone
    above the head excepted); joining a pod sets the manager to its head; removing a pod moves members who reported to its head to the head
    above. The tree flags `podHeadMismatch` for what is left. Naming a department head attaches the department's unassigned people.
  - Manual changes beat Keka: Assign writes and stamps only fields that changed; People edits (API-306) stamp manager, department and
    designation too, on the pilot.
  - UI: **People → Org tree** (`?view=tree`, pilot builds only) renders each department tree, pods, positions, `Manual override`
    badges with **Reset to Keka**, Assign/Slash dialogs, and recent Keka webhook activity.
- **Keka integration (D10 pilot exception).** Built on Keka's real API (developers.keka.com); code in `modules/pilot/org/keka*.ts`.
  - **Secrets** (Worker secrets, never in files): `KEKA_CLIENT_ID`, `KEKA_CLIENT_SECRET`, `KEKA_API_KEY`, `KEKA_COMPANY_URL`
    (`https://company.keka.com`, https only) and `KEKA_WEBHOOK_KEY` (our own random value, 32+ characters).
  - **Keka stays off beside persona sign-in.** On a build with persona sign-in (`ENVIRONMENT = "staging"` and a
    `PERSONA_ACCESS_CODE`, which is `pms-pilot`) the webhook is not mounted and API-403, 412 and 413 answer 409 `keka_not_configured`
    (`details.refusal`), whatever Keka secrets are set: anyone with the shared code would otherwise read or create real people.
    Two exceptions: a `*.kekademo.com` sandbox `KEKA_COMPANY_URL`; and, on a `staging` build only, the secret
    `KEKA_ON_WITH_PERSONA = "import-only"`, which opens API-403, 412 and 413 (admin only; the webhook and API-404 stay off) for
    the one-off import of "Staging with real people from Keka", and is deleted after it. Otherwise real Keka credentials belong
    on production only.
    `KEKA_COMPANY_URL` must be `https://<company>.keka.com` or `.kekademo.com` (the bearer token goes nowhere else, and
    redirects are never followed).
  - **A 403 from Keka** (the API key lacks the "Employee And Org Information" scope) is its own error: the event is `failed`
    with that summary (the webhook still answers 500 so Keka retries once it is granted), and API-403 answers 409 with
    `details.refusal = "keka_forbidden"`.
  - **Token.** `POST https://login.keka.com/connect/token` (sandbox: `login.kekademo.com`), form-encoded `grant_type=kekaapi`,
    `scope=kekaapi`, `client_id`, `client_secret`, `api_key`. Kept in memory until two minutes before `expires_in`; a 401 gets a
    new one once; a 429 with a short `Retry-After` is waited out once, otherwise it fails as retryable (Keka allows 50 requests a minute).
  - **Webhook** `POST /api/v1/webhooks/keka`: mounted only when `PRODUCT = "pilot"` and `KEKA_WEBHOOK_KEY` is set (32+).
    Keka does not sign webhooks, so the only authentication is the custom header `X-PMS-Webhook-Key` (SHA-256 digests,
    `crypto.subtle.timingSafeEqual`). The body is read with a 16 KB cap before the key is checked; JSON or form-encoded
    `{employeeIndentifier (sic), eventType, subDomain}`; `subDomain` must be the company's host. Its own limiter, `RL_WEBHOOK`
    (120 a minute; namespace 2004 staging, 3004 production). The route is named `WEBHOOK-KEKA` in the logs.
  - **An event is a nudge.** `eventType` is looked up in `KEKA_EVENT_KINDS` (keka-employee.ts; Keka's docs don't list the
    names, so the table is a guess to be corrected from the event log). An unmapped type is recorded as `needs_review` with
    `details.ignored = true` (the status CHECK has no `ignored`). A mapped one fetches `GET /hris/employees/{id}` and applies
    that CURRENT state, so processing an event twice is harmless; there is no deduplication, and a failed event is retried by Keka.
  - **Who is in the pilot** (keka-membership.ts): Working in Keka, in a department an admin chose (a department here with a Keka
    id), permanent (`workerType` 1), full time (`timeType` 1) and joined at least three calendar months ago. Keka's `inProbation`
    is not used. Everyone above a member by `reportsTo` who is Working is brought in too, to the top. The webhook creates members
    only (a manager above the teams arrives with the next import, unless already here); someone not here by Keka id who is not one is logged as outside the pilot and nothing changes. With no department
    chosen, it creates nobody.
  - **Applying:** new people through `provisionPerson` (they can sign in; an invitation row, no email); matched on `hr_system_id`, by work address only when
    the person has no Keka id yet; department and manager follow Keka unless `pilot_org_override` says otherwise (then
    skipped, Keka's value kept in `keka_value`); a member's unknown manager, a cycle, a move that would strand a pod
    or position, a rehire, an event that disagrees with Keka's state: `needs_review`. A relieved person goes through core
    `deactivate` (reports move up; the last admin's exit is `needs_review`). One `pilot.keka.ingest` audit per person, actor the system.
  - **The department** is read from the employee's `groups[]` (Keka's EmployeeProfile has no department field; `groupType` is an
    unlabelled integer). Groups are matched to the pilot's departments by Keka id only (`org_unit.hr_system_id`), never by name:
    Keka has same-named departments under other units. One hit is the department; none changes nothing; two is
    `department_unreadable` (`needs_review`).
  - **Writes are guarded in their own transaction** (the admin paths' guards): no pin on that field since the read, the manager still
    active (`stillActiveGuard`), no loop (`noLoopGuard`), and a department move only while no pod, position or department
    headship is open. A failed guard is `CONFLICT_STALE`, recorded `failed` (500), and Keka's retry sees the new state.
    `pilot_org_override.keka_value` follows Keka on every event for a pinned field and is NULL when Keka agrees or says nothing.
  - **API-412** `POST /api/v1/pilot/org/keka/departments` (admin): makes the pilot's departments exactly the listed top-level
    Keka departments (kept, linked by name, or created; the others are unlinked, nobody is moved). It reads Keka's departments
    only, so it returns no headcounts.
  - **API-413** `POST /api/v1/pilot/org/keka/import` (admin): creates, links and updates members and their managers, managers
    first, from the same plan as the preview. Never deactivates anyone, sends no email, and a second run changes nothing.
  - **API-403** `POST /api/v1/pilot/org/keka/sync-preview` (admin): a dry-run report of what the import would do, with counts for
    each pilot department and the top-level departments to choose from. Applies nothing. It lists (`left_pilot_scope`) linked
    people who are no longer members or their managers. It judges a manager as the apply does (left or suspended is `manager_unmatched`, a loop is `manager_cycle`) and lists people
    who are active here and linked to Keka but absent from its Working list (`not_working_in_keka`), unless the list was truncated.
    (API-401 and API-402 are the org tree's dry runs.)
  - **API-404** `POST /api/v1/pilot/org/keka/events/:id/replay` (admin): re-processes one `failed` or `needs_review` event row.
    Keka's CURRENT state for that employee is fetched by Keka id and applied (an unmapped event type is replayed as an update, or
    an exit when Keka shows them relieved); the result is a new row whose `details.replayOf` names the old one.
  - **The event log** keeps Keka's raw name in `eventType`, in the "Ignored" summary and in `details.eventType`, and our reading of
    it in `details.kind` (`added`, `updated`, `exited`; absent when unmapped).
  - **Keka setup (owner):** Settings > Communications > Event Triggers > +Add Action > Webhook: the URL is the pilot's origin plus
    `/api/v1/webhooks/keka`, with the custom header `X-PMS-Webhook-Key` set to the value of `KEKA_WEBHOOK_KEY`; one trigger each for
    employee added, updated and exited. `GET /hris/webhooks/retrylogs` shows Keka's delivery attempts.
  - `tools/keka-discover.mjs` prints counts and structure only (never names or emails), reading the four credentials from files in
    `pms-progress/.pilot-secrets/`.
