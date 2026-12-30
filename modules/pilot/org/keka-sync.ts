// "Sync from Keka", the dry run (API-403). An admin asks; this reads Keka once and the database once and reports what the
// import (API-413) WOULD do with the pilot's people, department by department, and what needs a person's eye. It changes
// nothing and writes nothing (not even an event). Only members and the managers above them are listed: the other thousands in Keka
// are counted nowhere but in their own department's totals.
import { PILOT_KEKA_MISMATCH_KINDS, type PilotKekaDepartmentChoice, type PilotKekaScopeReport, type PilotKekaSyncItem, type PilotKekaSyncReport } from '@pms/contracts/api';
import type { WsContext } from '@pms/workspace';
import type { KekaClientOptions } from './keka-client.ts';
import { type KekaEmployee, matchDepartment } from './keka-employee.ts';
import { departmentIdsOf, pilotMembership, scopeIds, tenureMet } from './keka-membership.ts';
import { type KekaSnapshot, readKeka } from './keka-read.ts';
import { pilotPeople, readState, type RunState, runPilot, syncItem } from './keka-run.ts';

const MAX_ITEMS = 1000;

/** People who are still part of the workspace, so their absence from Keka or from the pilot is news. */
const stillHere = (status: string): boolean => status === 'active' || status === 'on_notice';

/** Top-level departments, with how many Working employees each has, by name. */
export function departmentChoices(keka: KekaSnapshot): PilotKekaDepartmentChoice[] {
  return keka.departments
    .flatMap((d) => (d.id === null || d.parentId !== null ? [] : [{ kekaId: d.id.slice(0, 100), name: d.name.slice(0, 200), working: workingIn(keka, d.id).length }]))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 500);
}

export function workingIn(keka: KekaSnapshot, kekaId: string): KekaEmployee[] {
  return keka.employees.filter((e): e is KekaEmployee => e !== null && !e.relieved && departmentIdsOf(e).has(kekaId));
}

/** One row for each pilot department Keka still has. */
function scopeReport(ctx: WsContext, keka: KekaSnapshot, state: RunState): PilotKekaScopeReport[] {
  const rows: PilotKekaScopeReport[] = [];
  for (const d of state.departments) {
    const listed = d.hr_system_id === null ? undefined : keka.departments.find((k) => k.id === d.hr_system_id);
    if (d.hr_system_id === null || listed === undefined) continue;
    const excluded = { intern: 0, partTime: 0, under3Months: 0 };
    let members = 0;
    let probationFlagDisagrees = 0;
    const working = workingIn(keka, d.hr_system_id);
    for (const e of working) {
      const { reason } = pilotMembership(e, new Set([d.hr_system_id]), ctx.today);
      if (reason === undefined) members += 1;
      else if (reason !== 'outside') excluded[reason] += 1;
      // "In probation" in Keka should mean under three months by the pilot's rule, among the people that rule is for.
      if (e.workerType === 1 && e.timeType === 1 && e.inProbation !== null && e.inProbation === tenureMet(e, ctx.today)) probationFlagDisagrees += 1;
    }
    rows.push({ kekaId: d.hr_system_id.slice(0, 100), name: listed.name.slice(0, 200), departmentId: d.id, working: working.length, members, excluded, probationFlagDisagrees });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20);
}

export async function previewKekaSync(ctx: WsContext, options: KekaClientOptions = {}): Promise<PilotKekaSyncReport> {
  const keka = await readKeka(ctx, options);
  const state = await readState(ctx);
  const scope = scopeIds(state.departments);
  const people = pilotPeople(keka.employees, scope, ctx.today);
  const { entries } = await runPilot(ctx, people, state, false);

  // Departments.
  const missing: string[] = [];
  let matched = 0;
  for (const d of keka.departments) {
    if (matchDepartment(state.departments, { departmentId: d.id, departmentName: d.name }).kind === 'found') matched += 1;
    else if (missing.length < 100) missing.push(d.name.slice(0, 120));
  }

  const counts = { create: 0, link: 0, update: 0, unchanged: 0, review: 0, skip: 0 };
  const items: PilotKekaSyncItem[] = [];
  const add = (item: PilotKekaSyncItem): void => {
    counts[item.action] += 1;
    if (item.action !== 'unchanged' && items.length < MAX_ITEMS) items.push(item);
  };
  for (const e of entries) add(syncItem(e));
  // A record that could not be read could be anyone, so it is named as that.
  for (const e of keka.employees) if (e === null) add({ hrSystemId: '', displayName: '', action: 'skip', changes: [], flags: ['unreadable'], writes: false });

  // People here and linked to Keka who are no longer what the pilot brings in. Absent from the Working list: relieved
  // there (or never listed), and nothing else brings in an exit that arrived while Keka was refusing us. Listed but
  // neither a member nor a pilot manager: reported only. Both only when the list was read whole.
  if (!keka.employeesTruncated) {
    const working = new Set(keka.employees.flatMap((e) => (e === null ? [] : [e.id])));
    for (const p of state.people) {
      if (p.hr_system_id === null || !stillHere(p.status)) continue;
      const flag = !working.has(p.hr_system_id) ? 'not_working_in_keka' : scope.size > 0 && !people.has(p.hr_system_id) ? 'left_pilot_scope' : null;
      if (flag !== null) add({ hrSystemId: p.hr_system_id.slice(0, 100), displayName: p.display_name.slice(0, 200), action: 'review', changes: [], flags: [flag], writes: false });
    }
  }

  return {
    generatedAt: ctx.now,
    truncated: keka.departmentsTruncated || keka.employeesTruncated,
    dryRun: true,
    departments: { inKeka: keka.departments.length, matched, missing },
    people: { inKeka: people.size, ...counts },
    items,
    scope: scopeReport(ctx, keka, state),
    managersFromOutside: [...people.values()].filter((p) => p.role === 'manager').length,
    matching: PILOT_KEKA_MISMATCH_KINDS.flatMap((kind) => {
      const count = entries.filter((e) => e.findings.some((f) => f.kind === kind)).length;
      return count === 0 ? [] : [{ kind, count }];
    }),
    choices: departmentChoices(keka),
  };
}
