// 08 §6.3's relationship facts: one statement, run inside the resource's read batch (LL-27), and its row checked.
// Fitted to the schema: the department is `person_org_unit` (kind 'department'); the current joining date is
// `person.joined_on`, the date AZ-11's eligibility reads. Lines, units and heads are in force on [valid_from,
// valid_to) (AZ-33, the overlap trigger); a delegation counts while its state is active (§6.3). The assigned reviewer
// is 08 §6.6's "Reviewees": the accountable person on one of the subject's assignments in a cycle that has opened and
// not closed. Whether that person's rating window is open is the rating moment's to say (WI-LL-29), so callers add
// `reviewerWindowOpen` once it exists. capabilities.ts reads the same predicates, so the nav and `decide` agree.
import { AppError } from '@pms/platform/errors';
import { type IsoDate, type IsoInstant, isIsoDate, istDate } from '@pms/platform/time';
import type { Rel, RelationshipFacts } from './types.ts';

/** A line, unit membership or head row in force on `:today`. */
export const inForce = (t: string): string => `${t}.valid_from <= :today AND (${t}.valid_to IS NULL OR ${t}.valid_to > :today)`;
/** A primary line in force on `:today`, not voided. Dotted lines give nothing in v1 (AZ-77). */
export const primaryLine = (rl: string): string => `${rl}.kind = 'primary' AND ${rl}.voided_at IS NULL AND ${inForce(rl)}`;
/** An assignment, not cancelled, in a cycle that has opened and not yet closed: its accountable person reviews it. */
export const liveAssignment = (a: string, c: string): string => `${a}.state <> 'cancelled' AND ${c}.state IN ('open','closing','finalising')`;

const RELATIONSHIPS = `SELECT
  EXISTS (SELECT 1 FROM reporting_line rl WHERE rl.person_id = :s AND rl.manager_person_id = :me AND ${primaryLine('rl')}) AS is_primary_manager,
  EXISTS (SELECT 1 FROM org_ancestor o WHERE o.ancestor_id = :me AND o.descendant_id = :s AND o.depth = 2) AS is_skip_level,
  EXISTS (SELECT 1 FROM person_org_unit u JOIN org_unit_head h ON h.org_unit_id = u.org_unit_id
           WHERE u.person_id = :s AND u.kind = 'department' AND ${inForce('u')} AND h.head_person_id = :me AND ${inForce('h')}) AS is_department_head,
  EXISTS (SELECT 1 FROM assignment a JOIN cycle c ON c.id = a.cycle_id
           WHERE a.subject_person_id = :s AND a.accountable_person_id = :me AND ${liveAssignment('a', 'c')}) AS is_assigned_reviewer,
  (SELECT MIN(d.covers_from) FROM delegation d
    WHERE d.subject_person_id = :s AND d.delegate_person_id = :me AND d.state = 'active') AS delegation_covers_from,
  (SELECT u.org_unit_id FROM person_org_unit u WHERE u.person_id = :s AND u.kind = 'department' AND ${inForce('u')}
    ORDER BY u.valid_from DESC LIMIT 1) AS department_id,
  (SELECT p.joined_on FROM person p WHERE p.id = :s) AS joined_on`;

export interface FactsQuery {
  readonly sql: string;
  readonly params: Readonly<Record<string, string>>;
}

/** The statement for `me`'s relationships to subject `s` on `now`'s IST date: `prepare(db, q.sql, q.params)`. */
export function relationshipQuery(me: string, s: string, now: IsoInstant): FactsQuery {
  return { sql: RELATIONSHIPS, params: { me, s, today: istDate(now) } };
}

function bad(): AppError {
  return new AppError('INTERNAL', { reason: 'policy_facts_invalid' });
}

/** A 0 or 1 from SQLite. Anything else is a bug, never a decision. */
export function flag(v: unknown): boolean {
  if (v === 0 || v === 1) return v === 1;
  throw bad();
}

function date(v: unknown): IsoDate | null {
  if (v === null) return null;
  if (typeof v !== 'string' || !isIsoDate(v)) throw bad();
  return v;
}

/** A statement's single row as a record, or the same INTERNAL failure. */
export function factsRow(row: unknown): Record<string, unknown> {
  if (typeof row !== 'object' || row === null) throw bad();
  return row as Record<string, unknown>;
}

/** The statement's row, checked: D1 returns `unknown`, and a malformed row is a bug, never a decision. */
export function relationshipFacts(row: unknown): RelationshipFacts {
  const r = factsRow(row);
  const coversFrom = date(r.delegation_covers_from);
  const rels = new Set<Rel>();
  if (flag(r.is_primary_manager)) rels.add('primary_manager');
  if (flag(r.is_skip_level)) rels.add('skip_level');
  if (flag(r.is_department_head)) rels.add('department_head');
  if (flag(r.is_assigned_reviewer)) rels.add('assigned_reviewer');
  if (coversFrom !== null) rels.add('delegate');
  const dept = r.department_id;
  if (dept !== null && typeof dept !== 'string') throw bad();
  return { rels, delegationCoversFrom: coversFrom, subjectDepartmentId: dept, currentPeriodFrom: date(r.joined_on) };
}
