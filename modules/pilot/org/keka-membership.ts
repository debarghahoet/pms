// Who the pilot is for (owner, 23 December): a Keka employee who is Working, in one of the departments an admin chose,
// permanent, full time, and with us at least three calendar months, which is what "completed probation" means here (Keka's
// own `inProbation` flag is not used). Departments are decided by Keka's id ONLY: Keka has same-named sub-departments
// elsewhere ("Product", "Tech & Engineering" under another unit), so a name would let them in.
import { PILOT_MIN_TENURE_MONTHS } from '@pms/contracts/api';
import type { IsoDate } from '@pms/platform/time';
import type { DepartmentMatch, DepartmentRow, KekaEmployee } from './keka-employee.ts';

export type PilotExclusion = 'intern' | 'partTime' | 'under3Months' | 'outside';
export interface PilotMembership {
  readonly member: boolean;
  /** The first rule that fails, in this order: outside, intern, part time, under three months. */
  readonly reason?: PilotExclusion;
}

/** Every department id Keka puts on an employee: its `department` field, when a tenant sends one, and its `groups`. */
export function departmentIdsOf(emp: Pick<KekaEmployee, 'departmentId' | 'groups'>): ReadonlySet<string> {
  return new Set([emp.departmentId, ...emp.groups.map((g) => g.id)].filter((id): id is string => id !== null));
}

/** The date `months` calendar months before `today`; a day the month lacks becomes its last (31 May less 3 is 28 February). */
export function monthsBefore(today: IsoDate | string, months: number): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) - months;
  const [year, month] = [Math.floor(index / 12), (index % 12) + 1];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lastDay = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] as number;
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/** Whether they have been here long enough: joined on or before the day three months ago. No joining date is not long enough. */
export function tenureMet(emp: Pick<KekaEmployee, 'joinedOn'>, today: IsoDate | string): boolean {
  return emp.joinedOn !== null && emp.joinedOn <= monthsBefore(today, PILOT_MIN_TENURE_MONTHS);
}

export function pilotMembership(emp: KekaEmployee, scopeKekaIds: ReadonlySet<string>, today: IsoDate | string): PilotMembership {
  if (emp.relieved || ![...departmentIdsOf(emp)].some((id) => scopeKekaIds.has(id))) return { member: false, reason: 'outside' };
  if (emp.workerType !== 1) return { member: false, reason: 'intern' };
  if (emp.timeType !== 1) return { member: false, reason: 'partTime' };
  if (!tenureMet(emp, today)) return { member: false, reason: 'under3Months' };
  return { member: true };
}

/** The Keka ids of the departments in the pilot: exactly those linked here. */
export function scopeIds(rows: readonly DepartmentRow[]): ReadonlySet<string> {
  return new Set(rows.flatMap((r) => (r.hr_system_id === null ? [] : [r.hr_system_id])));
}

/**
 * The department of ours an employee is in: by Keka id only. None of the pilot's is `none` (no information: nobody is
 * moved out of a department because Keka has them elsewhere); two of them is `unreadable`.
 */
export function pilotDepartment(rows: readonly DepartmentRow[], emp: Pick<KekaEmployee, 'departmentId' | 'groups'>): DepartmentMatch {
  const ids = departmentIdsOf(emp);
  const hits = rows.filter((r) => r.hr_system_id !== null && ids.has(r.hr_system_id));
  const [only] = hits;
  if (only === undefined) return { kind: 'none' };
  return hits.length === 1 ? { kind: 'found', id: only.id } : { kind: 'unreadable' };
}
