// Which Keka departments the pilot covers (API-412), chosen by an admin and never written into the code. A department of
// ours is in the pilot exactly when it carries a Keka department id, so this makes those links match the list: kept,
// linked by name, or created; the rest are unlinked (nothing is archived and nobody is moved). Only top-level Keka
// departments can be chosen: Keka has same-named ones under other units, which the pilot leaves out.
import type { PilotKekaScope, PilotKekaScopeBody } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { Budget } from '@pms/platform/quota';
import { addDepartment, audit, prepare, type Stmt, wsAll, wsWrite, type WsContext } from '@pms/workspace';
import type { KekaClientOptions } from './keka-client.ts';
import { readKekaDepartments } from './keka-read.ts';

interface UnitRow {
  readonly id: string;
  readonly name: string;
  readonly hr_system_id: string | null;
  readonly archived: number;
}

/** At most 20 departments, two queries each to create, and a handful around them. */
const SCOPE_LIMITS = { queries: 60, subrequests: 40 };

const refuse = (refusal: string): AppError => new AppError('CONFLICT_STATE', { details: { refusal }, reason: refusal });

export async function setPilotDepartments(ctx: WsContext, body: PilotKekaScopeBody, options: KekaClientOptions = {}): Promise<PilotKekaScope> {
  // The departments only: reading the employees too would be some twenty of Keka's 50 requests a minute.
  const listed = await readKekaDepartments(ctx, options);
  const run: WsContext = { ...ctx, budget: new Budget(SCOPE_LIMITS) };
  const wanted = [...new Set(body.kekaDepartmentIds)].map((kekaId) => {
    const found = listed.departments.find((d) => d.id === kekaId);
    if (found === undefined) throw refuse('keka_department_unknown');
    if (found.parentId !== null) throw refuse('keka_department_not_top_level');
    return { kekaId, name: found.name.trim().slice(0, 120) };
  });
  const ids = new Set(wanted.map((w) => w.kekaId));

  const units = await wsAll<UnitRow>(run, `SELECT id, name, hr_system_id, archived FROM org_unit WHERE kind = 'department' ORDER BY created_at, id`);
  const stays = (u: UnitRow): boolean => u.archived === 0 && u.hr_system_id !== null && ids.has(u.hr_system_id);
  const departmentOf = new Map(units.filter(stays).map((u) => [u.hr_system_id as string, u.id] as const));
  const unlink = units.filter((u) => u.hr_system_id !== null && !stays(u));

  const taken = new Set(departmentOf.values());
  const link: { id: string; kekaId: string }[] = [];
  const create: typeof wanted = [];
  for (const w of wanted) {
    if (departmentOf.has(w.kekaId)) continue;
    const named = units.find((u) => u.archived === 0 && !taken.has(u.id) && u.name.toLowerCase() === w.name.toLowerCase());
    if (named !== undefined) {
      taken.add(named.id);
      departmentOf.set(w.kekaId, named.id);
      link.push({ id: named.id, kekaId: w.kekaId });
    } else {
      // Refused before anything is written: a name held by a department linked to another of the list, or given twice.
      const clash = units.some((u) => u.archived === 0 && u.name.toLowerCase() === w.name.toLowerCase()) || create.some((c) => c.name.toLowerCase() === w.name.toLowerCase());
      if (clash) throw refuse('department_name_taken');
      create.push(w);
    }
  }

  const setId = (id: string, kekaId: string | null): Stmt =>
    prepare(run.db, `UPDATE org_unit SET hr_system_id = :h, updated_at = :now, version = version + 1 WHERE id = :id`, { h: kekaId, id, now: run.now });
  const write = (changes: Stmt[], changed: string[]) =>
    wsWrite(run, changes, { audit: audit(run, { action: 'workspace.setting', resource: 'org_unit', ids: changed, basis: 'admin', fields: ['hrSystemId'] }) });

  // Unlinked first: a Keka id belongs to one department at a time.
  if (unlink.length + link.length > 0) {
    await write([...unlink.map((u) => setId(u.id, null)), ...link.map((l) => setId(l.id, l.kekaId))], [...unlink.map((u) => u.id), ...link.map((l) => l.id)]);
  }
  const made: { id: string; kekaId: string }[] = [];
  for (const c of create) {
    const { department } = await addDepartment(run, { name: c.name });
    departmentOf.set(c.kekaId, department.id);
    made.push({ id: department.id, kekaId: c.kekaId });
  }
  if (made.length > 0) await write(made.map((m) => setId(m.id, m.kekaId)), made.map((m) => m.id));

  return {
    departments: wanted.map((w) => ({ kekaId: w.kekaId, name: w.name, departmentId: departmentOf.get(w.kekaId) as string })),
  };
}
