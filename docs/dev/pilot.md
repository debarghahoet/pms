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
| Contracts | `packages/contracts/api/pilot.ts`: API-370 to API-377 (KPIs), API-380 to API-385 (self feedback), paths under `/api/v1/pilot` |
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
- Migrations 0006 and 0007 are applied to the remote pilot database: never edit them. 0008 and 0009 are the periods.

## Deploying and the demo data

- Every push to the `pilot` branch runs ci's gates, then deploys pms-pilot (`.github/workflows/deploy-pilot.yml`). Never tag the
  pilot branch: a `v*` tag deploys production.
- The demo data loads after a deploy only when the pushed commit's message contains `[seed pilot]`, and the database is wiped
  first only when it also contains `[wipe pilot]` (with a Time Travel restore point in the run's summary). A workflow can be
  started by hand only from the default branch, and nothing of the pilot goes there, so the commit message is the switch.

## Production pilot (`pms-pilot-prod`), Org tree, and Keka webhook (20 Dec 2026)

- **`pms-pilot` = staging/demo; `pms-pilot-prod` = clean production.** `apps/pms-web/wrangler.pilot-prod.toml` and
  `.github/workflows/deploy-pilot-prod.yml` (triggered on `pilot-prod` branch or manual dispatch) build with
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
- **Keka integration (D10 pilot exception):**
  - `POST /api/v1/webhooks/keka` is mounted only when `PRODUCT = "pilot"` and `KEKA_WEBHOOK_SECRET` (16+ chars) is set.
    Verifies HMAC-SHA256 (`x-keka-signature`) or bearer secret, deduplicates by `event_id`, respects `pilot_org_override`
    (storing skipped incoming values in `keka_value`), and applies slash-and-reparent on exit/delete.
  - `tools/keka-discover.mjs` performs read-only structure discovery using `KEKA_BASE_URL` and `KEKA_ACCESS_TOKEN` env vars.
