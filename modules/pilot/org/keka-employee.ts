// Reading what Keka returns. Keka's documentation gives the employee's reporting lines (`reportsTo`, `l2Manager`,
// `dottedLineManager`, each {id, firstName, lastName, email}) and the paging wrapper (`data`, `pageNumber`, `pageSize`,
// `totalPages`, `totalRecords`, `nextPage`), but not every field of an employee in a form we could check. So every guess
// about a shape is HERE, in one tolerant reader, and nowhere else: the owner can run tools/keka-discover.mjs, see the real
// field names, and change this file alone. What the reader cannot find it leaves null, and the caller treats a missing
// department or manager as "no information", never as "remove it".
import { normalEmail } from '@pms/access';
import type { PilotKekaEventKind } from '@pms/contracts/api';

export interface KekaEmployee {
  readonly id: string;
  /** Work email, lower case. */
  readonly email: string | null;
  readonly displayName: string | null;
  readonly designation: string | null;
  /** Keka's `employeeNumber`, the company code (GKL-…): trimmed, 1 to 40 characters, or null. */
  readonly employeeNumber: string | null;
  readonly departmentId: string | null;
  readonly departmentName: string | null;
  /**
   * Keka's `groups[]` ({id, title, groupType}) that were NOT recognisably a department by their type. Keka documents the
   * employee's department only here, and `groupType` is an unlabelled integer (0-9), so which group is the department is
   * found by matching against our departments (`matchDepartment`), never by the integer.
   */
  readonly groups: readonly KekaGroup[];
  /** The id of `reportsTo`, the primary manager. */
  readonly reportsToId: string | null;
  /** `YYYY-MM-DD`, when Keka gave a usable date. */
  readonly joinedOn: string | null;
  /** Keka's `workerType`: 1 permanent, 2 intern or contingent. Null when Keka gave none. */
  readonly workerType: number | null;
  /** Keka's `timeType`: 1 full time. Null when Keka gave none. */
  readonly timeType: number | null;
  /** Keka's own probation flag. Never decides anything: the preview only counts where it disagrees with the pilot's rule. */
  readonly inProbation: boolean | null;
  /** True when Keka says the person has been relieved (`employmentStatus` 1 or "Relieved"). ASSUMPTION: see parse. */
  readonly relieved: boolean;
}

export interface KekaGroup {
  readonly id: string | null;
  readonly title: string | null;
}

export interface KekaDepartment {
  readonly id: string | null;
  /** The parent department's id, or null for a top-level one. */
  readonly parentId: string | null;
  readonly name: string;
  readonly archived: boolean;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function text(v: unknown, max: number): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' || t.length > max ? null : t;
}

/** A small integer code Keka sends as a number (or its digits). */
function codeOf(v: unknown): number | null {
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  return typeof v === 'string' && /^\d{1,3}$/.test(v.trim()) ? Number(v) : null;
}

/** A parent id, where an all-zero GUID means none. */
function parentOf(v: unknown): string | null {
  const id = idOf(v);
  return id === null || /^[0-]+$/.test(id) ? null : id;
}

/** An id, or the id/identifier of an object that carries one. */
function idOf(v: unknown): string | null {
  if (isObj(v)) return text(v.id, 100) ?? text(v.identifier, 100);
  return text(v, 100);
}

/** A name, or the name/title of an object that carries one. */
function nameOf(v: unknown): string | null {
  if (isObj(v)) return text(v.name, 200) ?? text(v.title, 200);
  return text(v, 200);
}

function dateOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(v.trim());
  if (m === null) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (days === undefined || day < 1 || day > days || year < 1990) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/**
 * The department. Keka's EmployeeProfile has no department field: the documented place is `groups[]`, each
 * {id, title, groupType}, where `groupType` is an unlabelled integer (0-9; /hris/grouptypes lists the types). So:
 * - a group whose type NAMES a department (an object or a string saying "department", which the docs don't show but a
 *   tenant may send) is the department;
 * - every other group is kept in `groups`, and `matchDepartment` finds the department among them by id or title;
 * - `department`, `departmentName` and `departmentId` are read too, in case a tenant sends them, but nothing relies on them.
 */
function departmentOf(o: Obj): { id: string | null; name: string | null; groups: KekaGroup[] } {
  let id = idOf(o.departmentId) ?? idOf(o.departmentIdentifier);
  let name = text(o.departmentName, 200);
  if (o.department !== undefined) {
    id ??= isObj(o.department) ? idOf(o.department) : null;
    name ??= nameOf(o.department);
  }
  const groups: KekaGroup[] = [];
  if (Array.isArray(o.groups)) {
    for (const g of o.groups.slice(0, 50)) {
      if (!isObj(g)) continue;
      const kind = isObj(g.groupType) ? nameOf(g.groupType) : typeof g.groupType === 'string' ? g.groupType : null;
      const gid = idOf(g.id);
      const title = nameOf(g.title) ?? nameOf(g.name);
      if (kind !== null && /department/i.test(kind) && id === null && name === null) {
        id = gid;
        name = title;
      } else if (gid !== null || title !== null) {
        groups.push({ id: gid, title });
      }
    }
  }
  return { id, name, groups };
}

/**
 * ASSUMPTION (unverified): `employmentStatus` is 0 for Working and 1 for Relieved, or the words, as the list filter's
 * values (`Working|Relieved`) suggest.
 */
function isRelieved(v: unknown): boolean {
  if (typeof v === 'number') return v === 1;
  return typeof v === 'string' && /^(relieved|exited|separated|terminated)$/i.test(v.trim());
}

/** One employee as Keka returns it (the object itself, or a `{data: {...}}` wrapper), or null when it has no id. */
export function parseKekaEmployee(body: unknown): KekaEmployee | null {
  let o: unknown = body;
  if (isObj(o) && o.id === undefined && isObj(o.data)) o = o.data;
  if (!isObj(o)) return null;
  const id = idOf(o.id);
  if (id === null) return null;
  const email = text(o.email, 254) ?? text(o.workEmail, 254);
  const first = text(o.firstName, 80);
  const last = text(o.lastName, 80);
  const dept = departmentOf(o);
  return {
    id,
    email: email === null ? null : normalEmail(email),
    displayName: text(o.displayName, 120) ?? ([first, last].filter((p) => p !== null).join(' ') || null),
    // `jobTitle` is {identifier, title} in Keka's examples; a plain string is accepted too.
    designation: nameOf(o.jobTitle) ?? text(o.designation, 120),
    employeeNumber: text(o.employeeNumber, 40),
    departmentId: dept.id,
    departmentName: dept.name,
    groups: dept.groups,
    reportsToId: isObj(o.reportsTo) ? idOf(o.reportsTo) : null,
    joinedOn: dateOf(o.joiningDate),
    workerType: codeOf(o.workerType),
    timeType: codeOf(o.timeType),
    inProbation: typeof o.inProbation === 'boolean' ? o.inProbation : null,
    relieved: isRelieved(o.employmentStatus),
  };
}

/** One department from /hris/departments (id, parentId, name, isArchived), or null without a name. */
export function parseKekaDepartment(raw: unknown): KekaDepartment | null {
  if (!isObj(raw)) return null;
  const name = nameOf(raw);
  if (name === null) return null;
  return { id: idOf(raw.id), parentId: parentOf(raw.parentId ?? raw.parent), name, archived: raw.isArchived === true };
}

// ---------------------------------------------------------------------------------------------------------------
// The webhook's event names

/**
 * What Keka's `eventType` means to us. ASSUMPTION (unverified): Keka's docs don't list the exact event names, so these
 * are guesses for the three the pilot needs. Names are compared lower-case with everything but letters and digits
 * removed ("Employee Added", "employee.added" and "EMPLOYEE_ADDED" are all `employeeadded`). Anything not here is
 * recorded as `needs_review` with details `ignored: true`, so the log shows the owner the real names to add.
 * To change the mapping, change this table only.
 */
export const KEKA_EVENT_KINDS: Readonly<Record<string, PilotKekaEventKind>> = {
  employeeadded: 'added',
  employeecreated: 'added',
  employeejoined: 'added',
  employeeonboarded: 'added',
  newemployee: 'added',
  newjoiner: 'added',
  employeeupdated: 'updated',
  employeeprofileupdated: 'updated',
  employeedetailsupdated: 'updated',
  employeejobdetailsupdated: 'updated',
  employeemanagerchanged: 'updated',
  employeedepartmentchanged: 'updated',
  employeeexited: 'exited',
  employeerelieved: 'exited',
  employeeseparated: 'exited',
  employeeterminated: 'exited',
  employeeoffboarded: 'exited',
};

export function classifyKekaEvent(eventType: string): PilotKekaEventKind | null {
  const key = eventType.toLowerCase().replace(/[^a-z0-9]/g, '');
  // An own key only: 'constructor' and 'toString' are on every object and are not event names.
  return Object.hasOwn(KEKA_EVENT_KINDS, key) ? (KEKA_EVENT_KINDS[key] ?? null) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Matching a Keka department to ours

export interface DepartmentRow {
  readonly id: string;
  readonly name: string;
  readonly hr_system_id: string | null;
}

/**
 * `none`: Keka gave no department and no groups. `unreadable`: it gave groups, but none (or more than one) is one of our
 * departments, so which is the department can't be told. `unmatched`: Keka named a department we don't have.
 */
export type DepartmentMatch =
  | { readonly kind: 'none' }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'unmatched' }
  | { readonly kind: 'found'; readonly id: string };

function byIdOrName(rows: readonly DepartmentRow[], id: string | null, name: string | null): string | null {
  if (id !== null) {
    const byId = rows.find((r) => r.hr_system_id === id);
    if (byId !== undefined) return byId.id;
  }
  if (name !== null) {
    const wanted = name.toLowerCase();
    const named = rows.filter((r) => r.name.toLowerCase() === wanted);
    if (named.length === 1 && named[0] !== undefined) return named[0].id;
  }
  return null;
}

/**
 * A department Keka names outright (`departmentId`/`departmentName`): its id first (`org_unit.hr_system_id`), then its
 * name, case-insensitive; a name that fits two departments is unmatched, not guessed. Otherwise the employee's `groups`:
 * each is tried the same way, and exactly one distinct department among them is the answer (a location or cost-centre
 * group matches nothing of ours); none or several is `unreadable`. Nothing creates a department.
 */
export function matchDepartment(
  rows: readonly DepartmentRow[],
  emp: Pick<KekaEmployee, 'departmentId' | 'departmentName'> & { readonly groups?: readonly KekaGroup[] },
): DepartmentMatch {
  if (emp.departmentId !== null || emp.departmentName !== null) {
    const hit = byIdOrName(rows, emp.departmentId, emp.departmentName);
    return hit === null ? { kind: 'unmatched' } : { kind: 'found', id: hit };
  }
  const groups = emp.groups ?? [];
  if (groups.length === 0) return { kind: 'none' };
  const hits = new Set<string>();
  for (const g of groups) {
    const hit = byIdOrName(rows, g.id, g.title);
    if (hit !== null) hits.add(hit);
  }
  const [only] = [...hits];
  return hits.size === 1 && only !== undefined ? { kind: 'found', id: only } : { kind: 'unreadable' };
}
