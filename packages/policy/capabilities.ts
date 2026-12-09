// The person's capabilities for API-005's Session (contracts' CAPABILITIES, 09 §3.1; WI-LL-09): the navigation
// destinations that hold content for them, from each screen's "Who" in 09 §5. Only gate G1a's are sent, since no other
// screen is built; a capability's rule reads the principal's roles and one statement of facts, which reuses facts.ts's
// predicates so the nav never offers a relationship that `decide` doesn't see.
import { CAPABILITIES, type Capability } from '@pms/contracts/api';
import { type IsoInstant, istDate } from '@pms/platform/time';
import { type FactsQuery, factsRow, flag, inForce, liveAssignment, primaryLine } from './facts.ts';
import type { Principal, Role } from './types.ts';

/** What the rules need beyond the roles: one row for the principal `:p` on `:today`. */
export interface CapabilityFacts {
  /** A primary line to someone, in force today. */
  readonly hasReports: boolean;
  readonly isSkipLevel: boolean;
  /** Heads a department unit today. */
  readonly isDepartmentHead: boolean;
  /** Holds an active delegation (H11: not while on notice). */
  readonly isDelegate: boolean;
  /** Accountable for someone's assignment in a live cycle (08 §6.6's "Reviewees"). */
  readonly hasReviewees: boolean;
  /** …in a goals cycle (D26). */
  readonly hasGoalReviewees: boolean;
  /** On the roster of a goals cycle that wasn't cancelled: their goals are on My performance (D26). */
  readonly inGoals: boolean;
  /** A move into their team is waiting for them to accept (D50). */
  readonly moveWaiting: boolean;
  /**
   * Check-in work of their own (My tasks, API-007): accountable for, or the subject of, a check-in assignment in a
   * cycle that has opened and not closed, or a shared check-in of theirs still awaiting their acknowledgement.
   */
  readonly hasCheckinWork: boolean;
}

const CAPABILITY_FACTS = `SELECT
  EXISTS (SELECT 1 FROM reporting_line rl WHERE rl.manager_person_id = :p AND ${primaryLine('rl')}) AS has_reports,
  EXISTS (SELECT 1 FROM org_ancestor o WHERE o.ancestor_id = :p AND o.depth = 2) AS is_skip_level,
  EXISTS (SELECT 1 FROM org_unit_head h JOIN org_unit u ON u.id = h.org_unit_id
           WHERE h.head_person_id = :p AND u.kind = 'department' AND ${inForce('h')}) AS is_department_head,
  EXISTS (SELECT 1 FROM delegation d WHERE d.delegate_person_id = :p AND d.state = 'active') AS is_delegate,
  EXISTS (SELECT 1 FROM assignment a JOIN cycle c ON c.id = a.cycle_id
           WHERE a.accountable_person_id = :p AND a.subject_person_id <> :p AND ${liveAssignment('a', 'c')}) AS has_reviewees,
  EXISTS (SELECT 1 FROM assignment a JOIN cycle c ON c.id = a.cycle_id
           WHERE a.accountable_person_id = :p AND a.subject_person_id <> :p AND c.kind = 'goals' AND ${liveAssignment('a', 'c')}) AS has_goal_reviewees,
  EXISTS (SELECT 1 FROM cycle_participant cp JOIN cycle c ON c.id = cp.cycle_id
           WHERE cp.subject_person_id = :p AND c.kind = 'goals' AND c.state <> 'cancelled') AS in_goals,
  EXISTS (SELECT 1 FROM team_change t WHERE t.to_manager_person_id = :p AND t.kind = 'move' AND t.state = 'requested') AS move_waiting,
  (EXISTS (SELECT 1 FROM assignment a JOIN cycle c ON c.id = a.cycle_id
            WHERE (a.accountable_person_id = :p OR a.subject_person_id = :p) AND a.kind = 'checkin' AND ${liveAssignment('a', 'c')})
   OR EXISTS (SELECT 1 FROM record r WHERE r.subject_person_id = :p AND r.kind = 'checkin' AND r.state = 'submitted'
               AND r.ack_state = 'awaiting')) AS has_checkin_work`;

/** The statement for person `p`'s capability facts on `now`'s IST date: `prepare(db, q.sql, q.params)`. */
export function capabilityQuery(p: string, now: IsoInstant): FactsQuery {
  return { sql: CAPABILITY_FACTS, params: { p, today: istDate(now) } };
}

/** The statement's row, checked like `relationshipFacts`. */
export function capabilityFacts(row: unknown): CapabilityFacts {
  const r = factsRow(row);
  return {
    hasReports: flag(r.has_reports),
    isSkipLevel: flag(r.is_skip_level),
    isDepartmentHead: flag(r.is_department_head),
    isDelegate: flag(r.is_delegate),
    hasReviewees: flag(r.has_reviewees),
    hasGoalReviewees: flag(r.has_goal_reviewees),
    inGoals: flag(r.in_goals),
    moveWaiting: flag(r.move_waiting),
    hasCheckinWork: flag(r.has_checkin_work),
  };
}

type G1a = { [K in Capability]: (typeof CAPABILITIES)[K]['gate'] extends 'G1a' ? K : never }[Capability];
type Rule = (p: Principal, f: CapabilityFacts) => boolean;

/** A role in force; an on-notice person's suspended roles were never loaded (AZ-19). */
const holds =
  (...roles: Role[]): Rule =>
  (p) =>
    p.roles.some((g) => roles.includes(g.role));
/** H11: someone on notice keeps no delegate basis. */
const delegate = (p: Principal, f: CapabilityFacts) => f.isDelegate && p.status !== 'on_notice';

/** One rule per G1a capability, from its screen's "Who" (09 §5); a new G1a capability fails to compile until it has one. */
const RULES: Readonly<Record<G1a, Rule>> = {
  'me.goals': (_, f) => f.inGoals,
  // SCR-06: primary manager, delegate, assigned reviewer
  'team.my_team': (p, f) => f.hasReports || delegate(p, f) || f.hasReviewees,
  // SCR-06's changes: the manager, and a receiving manager with a move waiting before any reports (D50)
  'team.changes': (_, f) => f.hasReports || f.moveWaiting,
  'team.goals': (_, f) => f.hasGoalReviewees,
  // SCR-10: a primary manager for their reports; a delegate's read-only list
  'team.delegations': (p, f) => f.hasReports || delegate(p, f),
  // SCR-12: skip-level and department head for their area; HRBP in scope; HR admin; programme owner
  'oversight.completion': (p, f) => f.isSkipLevel || f.isDepartmentHead || holds('hr_admin', 'hrbp', 'programme_owner')(p, f),
  // SCR-14 under Programme: window dates in the owner's own programme (D25)
  'programme.cycles': holds('programme_owner'),
  'admin.programmes': holds('hr_admin', 'hrbp'), // SCR-13: HRBP read-only
  'admin.cycles': holds('hr_admin', 'hrbp'), // SCR-14: HRBP read-only
  'admin.roster': holds('hr_admin', 'hrbp'), // SCR-15: HRBP in scope
  'admin.data_quality': holds('hr_admin', 'system_admin'), // SCR-16
  'admin.people': holds('hr_admin', 'hrbp', 'system_admin'), // SCR-19: HRBP read-only, in scope
  'admin.programme_settings': holds('hr_admin'), // SCR-20
  'admin.system': holds('hr_admin', 'system_admin'), // SCR-22
  'admin.company_settings': holds('hr_admin'), // 13 §5
  // My tasks: check-in work of their own, or a delegate running someone's check-ins (AZ-65)
  'tasks.checkins': (p, f) => f.hasCheckinWork || delegate(p, f),
  // The workspace's screens: admin actions for HR admins, manager actions for anyone with a direct report today
  'workspace.admin': holds('hr_admin'),
  'workspace.manager': (_, f) => f.hasReports,
};

/** The principal's capabilities in the registry's order, each once (contracts' Session). */
export function capabilitiesFor(p: Principal, f: CapabilityFacts): Capability[] {
  const rules: Partial<Record<Capability, Rule>> = RULES;
  return (Object.keys(CAPABILITIES) as Capability[]).filter((c) => rules[c]?.(p, f) === true);
}
