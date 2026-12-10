# Workspace modules: the server side

How to add an endpoint to a workspace module in `modules/workspace/<module>` (okr, targets, meetings, feedback,
reviews, people, home, insights). The shared code is `modules/workspace/core`; the worked example is
`modules/workspace/core/orgEndpoints.ts` with its test `core/org.worker.test.ts` and its contract
`packages/contracts/api/ws-org.ts`.

## What you own

| Module | Contract file (`packages/contracts/api/`) | Contract table | Server table (`<module>/endpoints.ts`) | Ids | Paths | Schema prefix |
|---|---|---|---|---|---|---|
| okr | `ws-okr.ts` | `WS_OKR_ENDPOINTS` | `okrEndpoints` | API-200 to 219 | `/api/v1/goals/*` | `WsOkr` |
| targets | `ws-targets.ts` | `WS_TARGETS_ENDPOINTS` | `targetsEndpoints` | API-220 to 239 | `/api/v1/targets/*` | `WsTarget` |
| meetings | `ws-meetings.ts` | `WS_MEETINGS_ENDPOINTS` | `meetingsEndpoints` | API-240 to 259 | `/api/v1/one-on-ones/*` | `WsMeeting` |
| feedback | `ws-feedback.ts` | `WS_FEEDBACK_ENDPOINTS` | `feedbackEndpoints` | API-260 to 279 | `/api/v1/feedback/*` | `WsFeedback` |
| reviews | `ws-reviews.ts` | `WS_REVIEWS_ENDPOINTS` | `reviewsEndpoints` | API-280 to 299 | `/api/v1/reviews/*` | `WsReview` |
| people | `ws-people.ts` | `WS_PEOPLE_ENDPOINTS` | `peopleEndpoints` | API-300 to 329 | `/api/v1/people/*` | `WsPeople` |
| home | `ws-home.ts` | `WS_HOME_ENDPOINTS` | `homeEndpoints` | API-330 to 339 | `/api/v1/home` | `WsHome` |
| (core) | `ws-org.ts` | `WS_ORG_ENDPOINTS` | `orgEndpoints` | API-340 to 349 | `/api/v1/org/*` | `Ws` |
| insights | `ws-insights.ts` | `WS_INSIGHTS_ENDPOINTS` | `insightsEndpoints` | API-350 to 359 | `/api/v1/insights/*` | `WsInsights` |
| team | `ws-team.ts` | `WS_TEAM_ENDPOINTS` | `teamEndpoints` | API-360 to 369 | `/api/v1/team`, `/api/v1/team/people/*` | `WsTeam` |

Inside the org range, API-345 and API-346 (preferences, `/api/v1/org/prefs`, contract `ws-prefs.ts`, server
`modules/workspace/prefs`) and API-347 and API-348 (admin view-as, `/api/v1/org/view-as`, contract `ws-viewas.ts`,
server `modules/workspace/viewas`) belong to two tables outside the core, both wired into the contracts index,
`API_ENDPOINTS` and `WORKSPACE_ENDPOINTS`. `modules/workspace/index.test.ts` keeps those ids and roots free of every
other entry. API-340 to 344 and 349 are the
org table's own. Insights is a stub until its module agent fills it: an empty contract table and an empty server
table, both already wired, with its SPA area at `/insights` (shown in the navigation to managers and admins only).

My team (`modules/workspace/team`, SPA area `apps/pms-web/spa/areas/team`, `/team` and `/team/<id>`) reads the people below the signed-in
person at any depth, the scope Home's team block and Insights use (`REPORTS_OF_ME_SQL`); an admin may open any one person. Its
figures are Home's (it imports `home/measure.ts` and `home/period.ts`, so a number there is Home's for the same person and quarter),
and what the feedback and reviews modules keep from someone it keeps too, as Insights does: nothing about the caller, given-unasked
feedback only where it was shared with the manager chain, a grade only once published. A person out of reach is NOT_FOUND, the same
as an unknown id. Both reads answer counts, titles, dates and statuses, never a note, an answer, an action item's text or a reviewer.

Edit only your contract file and your module folder. Both tables are already wired: the contracts index and
`API_ENDPOINTS` re-export your contract table, `modules/workspace/index.ts` concatenates your server table, and the
adapter (`apps/pms-web/src/routes/workspace.ts`) serves every entry. Keep the two export names exactly as above.

Every exported name in a contract file starts with your schema prefix: the index re-exports all files with
`export *`, so a name two files share (or an existing one such as `Task` or `SubmitBody`) breaks the build for
everyone. Shared shapes are in `ws-org.ts`: `WsEndpoint`, `WsPerson`, `Thousandths` (with `toThousandths` and
`fromThousandths`), `WsQuestion`, `WsQuestionSet`, `WsAnswer`, `WsGrade`, `WsGradeScale`. The tables' enumerations
are in `ws-enums.ts` (`WS_OBJECTIVE_STATE` and the rest): build zod enums from them, `z.enum(WS_OBJECTIVE_STATE)`.

## Add an endpoint

1. **Contract entry**, in your `ws-<module>.ts`:

   ```ts
   export const WsOkrObjectiveParams = z.strictObject({ id: Id });
   export const WS_OKR_ENDPOINTS = {
     'API-203': { id: 'API-203', method: 'POST', path: '/api/v1/goals/objectives/:id/update', params: WsOkrObjectiveParams, body: WsOkrObjectiveUpdate, response: WsOkrObjective },
   } as const satisfies Record<string, WsEndpoint>;
   ```

   Only GET and POST; a write is a POST (`…/:id/update`, `…/:id/archive`). The key is the entry's id. Path parameters
   are letters only (`:id`, `:itemId`) and `params` is a strict object of exactly those names. A GET has no `body`;
   query values arrive as strings. The response is always a zod schema (JSON). Use `z.strictObject`.

   The adapter answers before your handler runs: 401 without a session, 403 for a POST without the CSRF header, 404
   for path parameters that fail `params` (an id of the wrong shape names nothing), 400 `VALIDATION_FAILED` naming
   the fields for a bad query or body. A POST whose entry has no `body` reads none.

2. **Handler**, in your `endpoints.ts` (split into more files as you like, but never one named `routes.ts`):

   ```ts
   import { WS_OKR_ENDPOINTS } from '@pms/contracts/api';
   import { audit, endpoint, forbidden, notFound, prepare, relationTo, wsFirst, wsWrite, type WsRoute } from '../core/index.ts';

   export const okrEndpoints: readonly WsRoute[] = [
     endpoint(WS_OKR_ENDPOINTS['API-203'], async (ctx, { params, body }) => {
       const row = await wsFirst<{ owner_person_id: string }>(ctx, 'SELECT owner_person_id FROM ws_objective WHERE id = :id', { id: params.id });
       const rel = row === null ? null : await relationTo(ctx, row.owner_person_id);
       if (row === null || rel === null || !rel.any) throw notFound('objective_unknown');   // no basis: same answer as "does not exist"
       if (!rel.self && !rel.admin) throw forbidden('objective_not_owner');                // may see it, may not change it
       await wsWrite(
         ctx,
         [prepare(ctx.db, 'UPDATE ws_objective SET title = :title, updated_at = :at WHERE id = :id', { title: body.title, at: ctx.now, id: params.id })],
         { audit: audit(ctx, { action: 'objective.write', resource: 'ws_objective', ids: [params.id], subjectPersonId: row.owner_person_id, fields: ['title'] }) },
       );
       return /* the contract's response */;
     }),
   ];
   ```

   `ctx` is the whole request: `db`, `now` (the one instant for every timestamp), `today` (the IST date for `_on`
   columns), `budget`, `actor` (`personId`, `isAdmin`), `env` (bindings, read-only, check for `undefined`),
   `appOrigin`, and `keys` only when the endpoint is declared with content. The handler's input and return types
   come from the contract entry. Never import Hono, and never read `Date`: use `ctx.now` and `@pms/platform/time`.
   Import from `../core/index.ts` and your own folder only, never from another module's folder: a module that
   needs another's data (the home dashboard) reads the `ws_` tables with its own SQL.

3. **Database.** `wsFirst`, `wsAll` and `wsRead` (several SELECTs as one query) read; `wsWrite(ctx, changes, { audit,
   reads })` writes as one transaction. SQL takes `:name` parameters through `prepare`. A request has **20 queries**:
   each helper call is one, so batch reads with `wsRead` and never query in a loop. New ids are `uuid()` from
   `@pms/platform/ids`. A UNIQUE clash surfaces as `CONFLICT_DUPLICATE`. The tables are in `db/schema/workspace.ts`
   (do not edit; ask the lead; the migration is `db/migrations/0004_workspace.sql`): all prefixed `ws_`, no `version` column (an UPDATE just sets `updated_at`), numbers
   people enter are integers in thousandths, `_on` is `YYYY-MM-DD`, `_at` is an instant, and CHECKs enforce the
   enumerations and lengths. **A failed CHECK or foreign key is a 500, not a 400**, so keep the contract inside the
   limits below and check that a person id is a real, active person (`isActivePerson`) before writing it.
   The older tables (`person`, `role_grant`, `org_unit`, `identity_link`) do have a `version` column and a trigger:
   an UPDATE there must also set `version = version + 1`, or it fails as `CONFLICT_STALE`.

4. **Authorisation**, with the org helpers. Admin means `ctx.actor.isAdmin` (an hr_admin role grant). Manager of X
   means X's primary reporting line leads to them, directly or up the chain.
   - `relationTo(ctx, personId)` gives `{ self, manager, admin, any }` for the signed-in person: one query.
   - `isManagerOf(ctx, managerId, personId)`, `managerOf`, `managerChain`, `directReports`, `allReports`,
     `isAdmin(ctx, personId)`, `departmentOf`, `isActivePerson`.
   - Names for a list: `peopleByIds(ctx, ids)` (a Map of `WsPerson`), or `peopleStmt` + `toPerson` inside your own
     `wsRead`. Pickers use API-341; `activePeople(ctx, { q, limit })` is the same read.
   - In SQL: `WHERE x.owner_person_id IN ${REPORTS_OF_ME_SQL}` with `{ me, today }` bound, and `activePerson('p')`.

   **The rule:** a caller with no basis to know a thing exists gets `notFound(...)`, the same as for an id that does
   not exist; `forbidden(...)` is only for someone who may see it but not do this; `invalid(['field'])` names bad
   fields; `conflict(...)` is for a state that does not allow the action. The `reason` argument goes to the log only.

5. **Sealing.** Free text in a `_ct` column is sealed. Declare the endpoint with content and use the same `what` to
   seal and to open; make the row's id first:

   ```ts
   endpoint(WS_MEETINGS_ENDPOINTS['API-245'], async (ctx, { body }) => {
     const id = uuid();
     const bodyCt = await seal(ctx, body.text, { table: 'ws_meeting_note', column: 'body_ct', rowId: id });
     …
   }, { content: true }),
   ```

   `open`, `openOrNull`, `sealJson` and `openJson` are the rest. Declare content only where needed: every other
   endpoint works before the content key is configured, and a list that shows no sealed text should not need it.

6. **Audit.** Every write passes `audit(ctx, { action, resource, ids, subjectPersonId?, basis?, fields? })` to
   `wsWrite`. Actions: `people.add`, `people.update`, `people.role`, `people.invite`, `objective.write`,
   `key_result.write`, `target.write`, `meeting.write`, `feedback.write`, `feedback.release`, `review.write`,
   `review.publish`, `workspace.setting`. `fields` holds names of changed fields, never values or text.

7. **Change log.** `activity(ctx, { entityKind, entityId, action, summary })` is the statement for a thing's change
   log (`ws_activity`), made to go in the same `wsWrite` as the change, so both commit or neither does:

   ```ts
   await wsWrite(ctx, [update, activity(ctx, { entityKind: 'objective', entityId: id, action: 'status_changed', summary: 'Changed the status to at risk' })], { audit: … });
   ```

   `entityKind` is one of `WS_ACTIVITY_ENTITY_KIND` (`objective`, `key_result`, `target`, `meeting`,
   `feedback_request`, `review_cycle`, `review`, `person`); `action` is a machine name of 1 to 40 characters;
   `summary` is one plain sentence of at most 300 characters (a longer one is cut, by character) and **never holds
   sealed content**: say that a note changed, not what it says. The actor is `ctx.actor` and the time is `ctx.now`.
   It is the history people read on the thing's page; `audit()` stays the separate record of who wrote which rows,
   and every write still needs it. Read the log with `wsAll` on `ix_ws_activity_entity`
   (`entity_kind`, `entity_id`, `created_at`).

8. **Settings.** `gradeScale(ctx)` and `questionSet(ctx, 'feedback_questions' | 'review_questions')` read the
   defaults migration 0004 inserts; copy them into a cycle's or a request's `_json` column when it is created.
   `settingStmt` replaces one. Every grade in the scale has a `band` (`low`, `medium` or `high`, the performance
   band a grade belongs to) and may have an `expectedShare`, a whole percent of people the grade is expected for
   (the defaults are 10, 20, 50, 15 and 5 for outstanding, exceeds, meets, partially meets and needs improvement,
   which add up to 100). Insights reads both: bands for the grade by potential grid, shares for the distribution.

## Admin view-as: what a handler must hold back

An admin may view the app as another person (API-347, for 30 minutes, with a recorded reason). For every request in
that time:

- `ctx.actor` IS the viewed person: their id, roles, `isAdmin` and reports. Every rule you write about who may see what
  already answers as that person. `ctx.viewAs` names the admin (`isViewOnly(ctx)` from `../core/index.ts` is true).
- Every write is refused with 403 before your handler runs (`apps/pms-web/src/http.ts`), so a handler needs no check
  for writes, and must not add one.
- A read must hold back two things the product promises are private, even from an admin looking in:
  - **private one-on-one notes** (`ws_meeting_note` with visibility private): leave them out of the answer;
  - **the viewed person's own 360 answers**: what they wrote about others, given or drafted. Their own released
    summary is theirs to see, and a reviewer's identity is never in any answer, for anyone.

  Return what a viewer with no right to those would get: the item left out, or the field empty. The contract stays
  the same; only the content changes.

```ts
import { endpoint, isViewOnly, wsAll } from '../core/index.ts';

endpoint(WS_MEETINGS_ENDPOINTS['API-245'], async (ctx, { params }) => {
  const notes = await wsAll<NoteRow>(ctx, NOTES_SQL, { meetingId: params.id, me: ctx.actor.personId });
  const shown = isViewOnly(ctx) ? notes.filter((note) => note.visibility !== 'private') : notes;
  return { notes: shown.map(toNote) };
}, { content: true });
```

- Test it with the test kit: `const ctx = { ...(await ctxFor(person)), viewAs: { adminPersonId: admin.id,
  adminPersonRef: 'ref-admin', adminDisplayName: 'HR Admin A', startedAt: NOW, expiresAt: NOW } }`, call your handler
  with it, and assert the private content is not in the answer. `apps/pms-web/src/routes/viewas.worker.test.ts` shows
  a whole viewing over HTTP, including the 403 on a write.

## Limits the tables enforce

| Table | Limits (beyond the enumerations in `ws-enums.ts`) |
|---|---|
| `ws_objective` | `title` 1 to 200; `description` up to 4000; `period_key` 1 to 20; `period_to >= period_from`; level `department` needs `org_unit_id`; never its own parent; `weight` a whole percent, 0 to 100 (default 0); `approval_state` one of `not_required` (default), `draft`, `submitted`, `approved`, `returned`; `submitted_at` and `decided_at` null or an instant; `decided_by_person_id` null or a person; `decision_note` null or up to 500 |
| `ws_comment` | `entity_kind` `objective` for now; `body` 1 to 2000, plain text; soft delete with `deleted_at`; read by `ix_ws_comment_entity` (`entity_kind`, `entity_id`, `created_at`) |
| `ws_activity` | `entity_kind` in `WS_ACTIVITY_ENTITY_KIND`; `action` 1 to 40; `summary` up to 300, plain, never sealed content; written through `activity()`; never updated |
| `ws_pref` | one row per (`person_id`, `key`); `key` 1 to 60; `value_json` valid JSON; written by the preferences endpoints, no other module touches it |
| `ws_view_as` | `session_id_hash` is the key; `reason` 5 to 300; `admin_person_id` and `target_person_id` differ; `expires_at > started_at`; `ended_at` null while it runs; read by `ix_ws_view_as_admin` (`admin_person_id`, `started_at`); written by the view-as endpoints only |
| `ws_key_result` | `title` 1 to 200; `unit` null or 1 to 20; `weight > 0` (1000 is a weight of 1); a boolean metric holds 0 or 1000 |
| `ws_kr_update` | `note` up to 2000; never updated |
| `ws_target` | `metric_name` 1 to 120; `period_label` 1 to 40; `period_to >= period_from` |
| `ws_target_entry` | `note` up to 500; one row per (`target_id`, `entry_on`): upsert with `ON CONFLICT (target_id, entry_on)` |
| `ws_meeting` | organizer and participant differ; `start_time` null or `HH:MM` |
| `ws_meeting_item`, `ws_meeting_note` | `text_ct` and `body_ct` are sealed and required |
| `ws_feedback_request` | `title` 1 to 200; state `released` needs `released_at`; `kind` `request` (default) or `given` |
| `ws_feedback_reviewer` | one row per (`request_id`, `reviewer_person_id`); state `submitted` needs `answers_ct` and `submitted_at`; `decline_reason` up to 500 |
| `ws_review_cycle` | `name` 1 to 120; `period_to >= period_from`; the two due dates may be null |
| `ws_review` | one row per (`cycle_id`, `subject_person_id`); `manager_person_id` may be null and never the subject; grades are keys of the cycle's `grade_scale_json`; `proposed_potential` and `final_potential` null or `low`, `medium`, `high`; `promotion_recommended` 0 or 1 (default 0); `promotion_note_ct` null or sealed (`v1.…`), so a handler that writes or reads it is declared with content |
| `ws_invitation` | one row per `person_id`; `email` lower case |

## What the org helpers read (the people module's write contract)

- **A person who counts:** `person.status` in (`active`, `on_notice`) and `suspended = 0`. Create people with
  `provisionPerson` from `@pms/access`, which also writes the rows sign-in needs (the audit reference, the identity
  link, the employment period).
- **Their manager:** a `reporting_line` row with `kind = 'primary'`, `valid_from <= today`, `valid_to` null or later,
  `voided_at` null. A line is history: a trigger refuses overlapping primary lines and any edit but closing or
  voiding. To change a manager, end the old line and insert a new one from today, in one `wsWrite`: an old line that
  began before today gets `valid_to = today`; one that began today (the usual case on launch day, since `valid_to`
  must be later than `valid_from`) gets `voided_at = now` instead. `source` must satisfy the CHECKs: `succession`
  needs nothing more; `load`, `manager` and `hr_correction` need a batch or team-change id.
- **Their department:** `person.department_id`, an `org_unit` of kind `department` (which needs a parent unit).
- **An admin:** an active `role_grant` with `role = 'hr_admin'` in force today (it needs an approval row or the
  bootstrap flag).

## Test a handler

The test kit is `modules/workspace/core/testkit.ts` (it needs the Workers test runtime, so it is not in
`core/index.ts`; import it from your test). One worker test file per module, `modules/workspace/<module>/<module>.worker.test.ts`, run alone:
`npx vitest run --project workers modules/workspace/<module>/<module>.worker.test.ts`.

```ts
import { beforeAll, expect, it } from 'vitest';
import { addPerson, call, ctxFor, rows, setupWorkspaceDb } from '../core/testkit.ts';
import { okrEndpoints } from './endpoints.ts';

beforeAll(async () => { await setupWorkspaceDb(); });          // migrations only, as production starts

it('hides an objective from someone with no basis', async () => {
  const manager = await addPerson('Tech Manager A');
  const report = await addPerson('Tech Engineer A', { managerId: manager.id });
  const other = await addPerson('Product Member A');
  const made = await call<{ id: string }>(okrEndpoints, 'API-201', await ctxFor(report), { body: { … } });
  await expect(call(okrEndpoints, 'API-202', await ctxFor(other), { params: { id: made.id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
});
```

For a realistic organisation, start from `createTestOrg()`, once per test file in `beforeAll`: on a migrations-only
database it makes the bootstrap admin the way a first sign-in does, two departments, and then each person the way
the people module will, with `provisionPerson` from `@pms/access`:

```
HR Admin A (hr_admin, no department, reports to nobody)
Department Head A ── Manager A ── Report A1, Report A2     (department A)
                  └─ Manager B ── Report B1                (department B)
```

```ts
const org = await createTestOrg();                       // admin, head, managerA, reportA1, reportA2, managerB, reportB1, departments
const ctx = await org.ctx(org.managerA);                 // a handler context at NOW, with the test content keys
const made = await call(okrEndpoints, 'API-201', ctx, { body });
```

`org.ctx(person)` builds a context for any of them (a `TestPerson` or an id) with test content keys, so `seal` and
`open` work on it directly; `call` still hands keys only to an endpoint declared with content, as the adapter does.
Use `addPerson`, `addLine` and `makeAdmin` for the cases production's door does not make: someone who has left, a
line that ended last month, a dotted line. Do not call `createTestOrg` and `setupWorkspaceDb` in one file.
The clock is `NOW` (11:00 IST on Wednesday 9 December 2026) and `TODAY` its IST date; `rows(sql, ...binds)` reads rows
back for assertions.

`call` runs the endpoint as the adapter does: it parses params, query and body with your contract, supplies the
content keys only if the endpoint declares content, and checks the answer against the response schema. `addPerson`
takes `{ managerId, departmentId, designation, admin, status }`; `addDepartment`, `addLine` and `makeAdmin` are
there too. People are role labels with addresses ending `@synthetic.example`; never a real name.

## Checks before you hand over

`npx tsc --noEmit -p tsconfig.worker.json`, `npx eslint <your files>`, your worker test, and
`npx vitest run --project node modules/workspace/index.test.ts`, which checks every table: ids in range and unique,
paths under your root, one handler per contract entry. Also `npm run db:check` if you were ever given a schema change.
