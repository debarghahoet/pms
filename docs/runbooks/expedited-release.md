# Expedited release: every check, run fast

When the owner says "expedite", "push it to production" or anything like it, the release still passes **every**
gate in `release-train.md`. Speed comes from running the gates side by side and fixing what they find at once,
never from skipping them. "Push it" is not permission to skip a check. Only the owner's explicit words
"skip <named gate>" skip a gate, and the owner note then says so.

**Target time:** from "expedite" to production in 2 to 3 hours for a patch, and in half a day for a minor version.

## Who does what

| Role | Who | Does |
|---|---|---|
| Lead | The orchestrating session (Opus) | Freezes the scope, runs the gates, merges fixes one at a time, tags, watches the deploy, writes the owner note |
| Fixers | One builder agent per fix (Sonnet), each in its own worktree | Fix one finding each, with tests, and commit |
| Checker | A separate agent (Opus) that did not build the release | Checks the changed screens against `docs/design/ui-standards.md` and the owner-input checklist |

## The steps

| # | Step | Time box | Done when |
|---|---|---|---|
| 0 | **Freeze the scope.** Choose the commit (the head of main). List what changed since the last tag, its migrations, and any open owner decision that touches it. Write the release card in `pms-progress/` (version, commit, contents, migrations, open items). | 10 min | The card exists |
| 1 | **Automated gates.** ci is green on the commit (check, e2e, e2e-signed-in, secrets). deploy-staging passed, with its smoke journey. `pushguard.sh` is clean: noreply identity, gitleaks, the name check. | 30 min | All green |
| 2 | **Screens on staging.** Every changed screen, signed in as each affected persona, at 1440 and 360: the five screenshot checks in ui-standards and the touched checklist items. The checker does this in parallel with step 1. | 45 min | A list of findings, possibly empty |
| 3 | **Fix.** Each finding goes to a fixer. Fixes merge one at a time, and steps 1 and 2 repeat for what they changed only. A finding that is not fixed goes in the card as "known, not blocking", with the reason. | As needed | No open findings, or the owner has seen the known list |
| 4 | **Owner decisions.** Any open decision that touches the release goes to the owner as one question, with a recommended default. If there is no answer within the time box, the default is used and the owner note says so. | 15 min | Every decision answered or defaulted |
| 5 | **Tag.** Note the Unix time (`date +%s`) for a D1 restore point. Make an annotated tag with the noreply identity. Its message lists the contents and what is held back. Push the tag. | 10 min | The tag is pushed |
| 6 | **Deploy.** Watch deploy-prod: the staged check, the `production` environment approval, migrations, Workers, Pages, smoke. | 15 min | The run is green |
| 7 | **After production.** `/healthz`, the sign-in page and the static assets answer 200. The served bundle's file name matches the build tested on staging. The changed screens are opened in a browser by someone with a production account. Watch the Worker's logs for 5 minutes (`wrangler tail pms-web --format json`; count status classes and exceptions only, never print request contents). | 15 min | No 5xx, no exceptions, screens checked |
| 8 | **Owner note.** What shipped, each gate and its result, anything not done and why, known defects, the rollback point. | 5 min | Sent |

Never call a release "live" or "done" before step 7 is complete.

## When a gate cannot run

If a gate cannot run for lack of access (for example a code or an account), ask the owner for that access in one
message straight away, and carry on with the other gates meanwhile. Do not tag until the missing gate has run, or the
owner has said "skip" for it by name.

## Keep main releasable

- New features and experiments go to the **dev** environment first (a `dev` branch deployed to its own Worker and
  database). Main only receives work that is ready for staging.
- That way an expedited release is always "the head of main", and nothing half-finished holds it up.

## Things that make this fast (set up once)

| Prerequisite | Why |
|---|---|
| The staging persona access code available to the lead on the build machine, kept in the session's secrets folder, never in the repository | Step 2 needs to sign in on staging |
| A production check account: a work Google account for a test person, with no access beyond an employee's | Step 7's browser check, without the owner |
| Required reviewers on the GitHub `production` environment, or a recorded decision that none are needed | deploy-prod says it waits for approval; on 18 December it did not |
| The dev environment | Keeps main releasable |
