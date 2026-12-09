// AZ-11 (a) to (d): who may hold a session today (08 §8.2, §8.3). One rule in two forms: `ineligibility` for the
// per-request check and the sign-in outcome, and ELIGIBLE_SQL for the sign-in batch's guard. eligibility.worker.test.ts
// runs both over one table of cases, so they can't drift apart.
import type { IsoDate } from '@pms/platform/time';

export interface PersonState {
  readonly status: string;
  readonly suspended: boolean;
  /** `person.joined_on`. A person with none has no joining date "on or before today" (AZ-11 b), so isn't eligible. */
  readonly joinedOn: string | null;
  readonly exitedOn: string | null;
}

/** The outcome page a refused person sees (contracts' SIGN_IN_OUTCOMES, 09 §4.1). */
export type Ineligible = 'no_access' | 'suspended' | 'pre_joining';

/**
 * Null when the person may hold a session on `today` (IST). An exit comes first, so someone who has left sees the one
 * "no access" page and never learns more (D51); access ends at 23:59:59 IST on the exit date (AZ-11).
 */
export function ineligibility(p: PersonState, today: IsoDate): Ineligible | null {
  if (p.status === 'exited' || (p.exitedOn !== null && p.exitedOn < today)) return 'no_access';
  if (p.suspended) return 'suspended';
  if (p.status === 'pre_joining' || (p.joinedOn !== null && p.joinedOn > today)) return 'pre_joining';
  if (p.joinedOn === null || (p.status !== 'active' && p.status !== 'on_notice')) return 'no_access';
  return null;
}

/** The same rule for the person aliased `alias`, with `:today` bound to the IST date. */
export function eligibleSql(alias: string): string {
  return `${alias}.status IN ('active','on_notice') AND ${alias}.suspended = 0 AND ${alias}.joined_on <= :today
    AND (${alias}.exited_on IS NULL OR ${alias}.exited_on >= :today)`;
}

/**
 * AZ-11 (e), an access basis, for the person bound to `:p` *(proposal; WI-LL-09's facts refine it)*: a granted
 * role in force; a roster place or an assigned reviewer's place (`cycle_participant`); a primary line in force today
 * over someone on a roster; an active delegation, hand-off, split-rating, case or break-glass grant; or records of
 * their own. Every branch is an indexed lookup. A line alone isn't a basis, so people outside every programme (Sales
 * in v1) get "no access". A line is in force on [valid_from, valid_to), as in WI-LL-09's facts (08 §6.3), and a
 * dotted line gives nothing (AZ-77). A role grant's `valid_to` is its last day (AZ-02).
 *
 * The workspace adds one more: an open employment period. Its modules (goals, targets, one-on-ones, feedback,
 * reviews) are keyed on the person alone and need no programme, so everyone the people admin has added, and who has
 * not left, has something to open. A person row without a period (never provisioned) still has no basis.
 */
export const BASIS_SQL = `(
  EXISTS (SELECT 1 FROM role_grant g WHERE g.person_id = :p AND g.state = 'active'
           AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today))
  OR EXISTS (SELECT 1 FROM cycle_participant cp WHERE cp.subject_person_id = :p)
  OR EXISTS (SELECT 1 FROM cycle_participant cp WHERE cp.accountable_person_id = :p)
  OR EXISTS (SELECT 1 FROM reporting_line rl JOIN cycle_participant cp ON cp.subject_person_id = rl.person_id
              WHERE rl.manager_person_id = :p AND rl.kind = 'primary' AND rl.voided_at IS NULL AND rl.valid_from <= :today
                AND (rl.valid_to IS NULL OR rl.valid_to > :today))
  OR EXISTS (SELECT 1 FROM delegation d WHERE d.delegate_person_id = :p AND d.state = 'active')
  OR EXISTS (SELECT 1 FROM handoff_grant h WHERE h.old_manager_person_id = :p AND h.state = 'active')
  OR EXISTS (SELECT 1 FROM handoff_grant h WHERE h.new_manager_person_id = :p AND h.state = 'active')
  OR EXISTS (SELECT 1 FROM split_rating_grant s WHERE s.grantee_person_id = :p AND s.state = 'active')
  OR EXISTS (SELECT 1 FROM case_grant cg WHERE cg.requester_person_id = :p AND cg.state = 'active')
  OR EXISTS (SELECT 1 FROM break_glass_grant b WHERE b.requester_person_id = :p AND b.state = 'active')
  OR EXISTS (SELECT 1 FROM record r WHERE r.subject_person_id = :p)
  OR EXISTS (SELECT 1 FROM record r WHERE r.author_person_id = :p)
  OR EXISTS (SELECT 1 FROM employment_period e WHERE e.person_id = :p AND e.exited_on IS NULL)
)`;

/**
 * §8.2's privileged session, for `:p` at `:now` and `:today`: HR admin or System admin in force, or an active case
 * or break-glass grant. Its idle limit is 15 minutes, not 30 (AZ-14).
 */
export const PRIVILEGED_SQL = `(
  EXISTS (SELECT 1 FROM role_grant g WHERE g.person_id = :p AND g.role IN ('hr_admin','system_admin') AND g.state = 'active'
           AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today))
  OR EXISTS (SELECT 1 FROM case_grant cg WHERE cg.requester_person_id = :p AND cg.state = 'active'
              AND (cg.expires_at IS NULL OR cg.expires_at > :now))
  OR EXISTS (SELECT 1 FROM break_glass_grant b WHERE b.requester_person_id = :p AND b.state = 'active'
              AND (b.expires_at IS NULL OR b.expires_at > :now))
)`;

/** A System admin in force: the one person a `locked` mode still lets in (AZ-21, H2). */
export const SYSTEM_ADMIN_SQL = `EXISTS (SELECT 1 FROM role_grant g WHERE g.person_id = :p AND g.role = 'system_admin'
  AND g.state = 'active' AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today))`;
