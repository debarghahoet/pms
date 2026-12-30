// The import (API-413): the pilot's members and everyone above them, from the same plan the preview shows (keka-run.ts). A
// created person signs in with their work address like anyone an admin adds; no email is sent. A second run changes
// nothing. Nobody is deactivated.
//
// Each person is one or two queries, far past a request's ordinary 20, so the run has its own budget: D1 allows 1,000 a
// Worker invocation on the paid plan, and what is left of it after the session's own stays spare. A run that would pass
// the budget stops between people, says `truncated`, and the next one carries on.
import type { PilotKekaImportResult, PilotKekaSyncItem } from '@pms/contracts/api';
import { Budget } from '@pms/platform/quota';
import type { WsContext } from '@pms/workspace';
import type { KekaClientOptions } from './keka-client.ts';
import { scopeIds } from './keka-membership.ts';
import { readKeka } from './keka-read.ts';
import { clearUncovered, pilotPeople, readState, runPilot, syncItem } from './keka-run.ts';

const IMPORT_LIMITS = { queries: 900, subrequests: 40 };
const MAX_ITEMS = 1000;

export async function importKekaPeople(ctx: WsContext, options: KekaClientOptions = {}, limits = IMPORT_LIMITS): Promise<PilotKekaImportResult> {
  const keka = await readKeka(ctx, options);
  const run: WsContext = { ...ctx, budget: new Budget(limits) };
  const state = await readState(run);
  const scope = scopeIds(state.departments);
  const people = pilotPeople(keka.employees, scope, ctx.today);
  const { entries, stopped } = await runPilot(run, people, state, true);
  // With no department chosen nobody is looked at, so nothing is known to be gone.
  if (!stopped && !keka.employeesTruncated && scope.size > 0) await clearUncovered(run, people, state);

  const counts = { create: 0, link: 0, update: 0, unchanged: 0, review: 0, failed: 0, skip: 0 };
  const items: PilotKekaSyncItem[] = [];
  for (const e of entries) {
    counts[e.action] += 1;
    if ((e.action === 'review' || e.action === 'failed') && items.length < MAX_ITEMS) items.push(syncItem(e));
  }
  return {
    created: counts.create,
    linked: counts.link,
    updated: counts.update,
    unchanged: counts.unchanged,
    review: counts.review,
    failed: counts.failed,
    items,
    truncated: stopped || keka.departmentsTruncated || keka.employeesTruncated,
  };
}
