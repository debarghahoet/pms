// 08 §6.3's relationship facts: one statement, run inside the resource's read batch (LL-27), and its row checked.
// Fitted to the schema: the department is `person_org_unit` (kind 'department'); the current joining date is
// `person.joined_on`, the date AZ-11's eligibility reads. Lines and units are [valid_from, valid_to) (AZ-33, the
// overlap trigger); a delegation counts while its state is active (§6.3). No assigned-reviewer fact yet: that is
// the rating moment's reviewer (WI-LL-29), so callers add it with `reviewerWindowOpen` once it exists.
import { AppError } from '@pms/platform/errors';
import { type IsoDate, type IsoInstant, isIsoDate, istDate } from '@pms/platform/time';
import type { Rel, RelationshipFacts } from './types.ts';

const RELATIONSHIPS = `SELECT
  EXISTS (SELECT 1 FROM reporting_line rl WHERE rl.person_id = :s AND rl.manager_person_id = :me AND rl.kind = 'primary'
           AND rl.voided_at IS NULL AND rl.valid_from <= :today AND (rl.valid_to IS NULL OR rl.valid_to > :today)) AS is_primary_manager,
  EXISTS (SELECT 1 FROM org_ancestor o WHERE o.ancestor_id = :me AND o.descendant_id = :s AND o.depth = 2) AS is_skip_level,
  EXISTS (SELECT 1 FROM person_org_unit u JOIN org_unit_head h ON h.org_unit_id = u.org_unit_id
           WHERE u.person_id = :s AND u.kind = 'department' AND u.valid_from <= :today AND (u.valid_to IS NULL OR u.valid_to > :today)
             AND h.head_person_id = :me AND h.valid_from <= :today AND (h.valid_to IS NULL OR h.valid_to > :today)) AS is_department_head,
  (SELECT MIN(d.covers_from) FROM delegation d
    WHERE d.subject_person_id = :s AND d.delegate_person_id = :me AND d.state = 'active') AS delegation_covers_from,
  (SELECT u.org_unit_id FROM person_org_unit u WHERE u.person_id = :s AND u.kind = 'department'
     AND u.valid_from <= :today AND (u.valid_to IS NULL OR u.valid_to > :today) ORDER BY u.valid_from DESC LIMIT 1) AS department_id,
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

function flag(v: unknown): boolean {
  if (v === 0 || v === 1) return v === 1;
  throw bad();
}

function date(v: unknown): IsoDate | null {
  if (v === null) return null;
  if (typeof v !== 'string' || !isIsoDate(v)) throw bad();
  return v;
}

/** The statement's row, checked: D1 returns `unknown`, and a malformed row is a bug, never a decision. */
export function relationshipFacts(row: unknown): RelationshipFacts {
  if (typeof row !== 'object' || row === null) throw bad();
  const r = row as Record<string, unknown>;
  const coversFrom = date(r.delegation_covers_from);
  const rels = new Set<Rel>();
  if (flag(r.is_primary_manager)) rels.add('primary_manager');
  if (flag(r.is_skip_level)) rels.add('skip_level');
  if (flag(r.is_department_head)) rels.add('department_head');
  if (coversFrom !== null) rels.add('delegate');
  const dept = r.department_id;
  if (dept !== null && typeof dept !== 'string') throw bad();
  return { rels, delegationCoversFrom: coversFrom, subjectDepartmentId: dept, currentPeriodFrom: date(r.joined_on) };
}
