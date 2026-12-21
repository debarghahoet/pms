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
  readonly departmentId: string | null;
  readonly departmentName: string | null;
  /** The id of `reportsTo`, the primary manager. */
  readonly reportsToId: string | null;
  /** `YYYY-MM-DD`, when Keka gave a usable date. */
  readonly joinedOn: string | null;
  /** True when Keka says the person has been relieved (`employmentStatus` 1 or "Relieved"). ASSUMPTION: see parse. */
  readonly relieved: boolean;
}

export interface KekaDepartment {
  readonly id: string | null;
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
 * The department: ASSUMPTION (unverified) that it is any of `department` (a name or an object), `departmentName`,
 * `departmentId`, or an entry of `groups` whose type says "department". Keka's group types are listed at /hris/grouptypes.
 */
function departmentOf(o: Obj): { id: string | null; name: string | null } {
  let id = idOf(o.departmentId) ?? idOf(o.departmentIdentifier);
  let name = text(o.departmentName, 200);
  if (o.department !== undefined) {
    id ??= isObj(o.department) ? idOf(o.department) : null;
    name ??= nameOf(o.department);
  }
  if (id === null && name === null && Array.isArray(o.groups)) {
    for (const g of o.groups) {
      if (!isObj(g)) continue;
      const kind = isObj(g.groupType) ? nameOf(g.groupType) : typeof g.groupType === 'string' ? g.groupType : null;
      if (kind !== null && /department/i.test(kind)) {
        id = idOf(g.id);
        name = nameOf(g.title) ?? nameOf(g.name);
        break;
      }
    }
  }
  return { id, name };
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
    departmentId: dept.id,
    departmentName: dept.name,
    reportsToId: isObj(o.reportsTo) ? idOf(o.reportsTo) : null,
    joinedOn: dateOf(o.joiningDate),
    relieved: isRelieved(o.employmentStatus),
  };
}

/** One department from /hris/departments (id, parentId, name, isArchived), or null without a name. */
export function parseKekaDepartment(raw: unknown): KekaDepartment | null {
  if (!isObj(raw)) return null;
  const name = nameOf(raw);
  if (name === null) return null;
  return { id: idOf(raw.id), name, archived: raw.isArchived === true };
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

export type DepartmentMatch = { readonly kind: 'none' } | { readonly kind: 'unmatched' } | { readonly kind: 'found'; readonly id: string };

/**
 * Keka's department id first (`org_unit.hr_system_id`), then its name, case-insensitive; a name that fits two
 * departments is unmatched, not guessed. Nothing creates a department: an unmatched one is for a person to fix.
 */
export function matchDepartment(rows: readonly DepartmentRow[], emp: Pick<KekaEmployee, 'departmentId' | 'departmentName'>): DepartmentMatch {
  if (emp.departmentId === null && emp.departmentName === null) return { kind: 'none' };
  if (emp.departmentId !== null) {
    const byId = rows.find((r) => r.hr_system_id === emp.departmentId);
    if (byId !== undefined) return { kind: 'found', id: byId.id };
  }
  if (emp.departmentName !== null) {
    const wanted = emp.departmentName.toLowerCase();
    const named = rows.filter((r) => r.name.toLowerCase() === wanted);
    if (named.length === 1 && named[0] !== undefined) return { kind: 'found', id: named[0].id };
  }
  return { kind: 'unmatched' };
}
