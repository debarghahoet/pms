// A demo history for the owner's own staging account (WI-LL-07's staging demo, the owner's slice). The staging seed fills the synthetic personas; the person
// that the deploy's admin list makes at its first sign-in (`ensureBootstrapAdmin`) has no history, so their Home, Goals, Targets, 1:1s, Feedback, Reviews and
// My team read as empty. This module gives that person a consistent one, WITHOUT a wipe and without a name, an address or an id of theirs in any file:
//   - The person is found when the file runs, by what only `ensureBootstrapAdmin` writes: an `hr_admin` grant whose approval was decided for the reason
//     'bootstrap_admin' (the seed's own bootstrap people have no approval). Rows name them by a sentinel id, which `ownerDemoSql` replaces with a subquery
//     that reads that person (ordered by created_at, then id, so slot 0 is always the same person).
//   - They are given a synthetic department "Employee Experience": a new head above them (new, so no existing persona gains a report), four reports and a
//     peer, all new synthetic people; goals, targets, 1:1s, feedback and reviews for Q2, Q3 and Q4 2026, from the showcase's own writers so the rules and the
//     numbers agree across the screens. Nothing that exists is moved or changed except the owner's own row (department, designation and joining date).
//   - Every row is insert-if-absent, like the seed's, and its id depends on a key, not on a date: a second run with the same as-of day writes nothing.
// Staging only: the files abort on a database that does not hold the base seed (production never does), and the CLI (db/tools/seed-owner.mjs) refuses any
// target but pms-staging. Pure: no I/O, no clock.
import { seedId } from './ids.ts';
import { type Cadence, HISTORY_FROM, hashOf, type PairPlan, planPair } from './meeting-plan.ts';
import { type Org, type SeedPerson, writeOrg } from './org.ts';
import { goLiveFile, sha256Hex } from './people-files.ts';
import { managerAssessment, recommendsPromotion, selfReview, type Grade, type Potential } from './review-text.ts';
import { emailOf, type PersonSpec } from './roster.ts';
import { SEED_EMAIL_DOMAIN } from './personas.ts';
import { literal, tierStatements, type SealFn } from './sql.ts';
import { type DayNumber, isoDate, ist, parseIsoDate } from './time.ts';
import { writeFeedbackHistory } from './feedback-history.ts';
import { companyGoalId, departmentGoalId, parentOf } from './workspace-align.ts';
import { halfOf, quarterOf } from './workspace-performance.ts';
import {
  type DraftPlan,
  type GoalPlan,
  goalWriter,
  kr,
  REFERENCE_ELAPSED,
  targetWriter,
  type TargetShape,
  writeDrafts,
} from './workspace-showcase.ts';
import { feedbackWriters, type Reviewer, writeMeetings } from './workspace.ts';
import { sealedRow, type Op, SeedWriter } from './writer.ts';

/** How many owner accounts one run can serve: each gets a team of its own. */
export const MAX_OWNERS = 3;

/** The joining date given to an owner whose row says they joined on the day they first signed in: before the history begins, so Q2 shows them at work. */
const OWNER_JOINED = '2025-01-06';
/** The day the new people's lines and department membership begin: the first day of the history. */
const TEAM_FROM = HISTORY_FROM;

const SLOT_LETTER = ['', ' B', ' C'] as const;
const slotKey = (slot: number): string => (slot === 0 ? 'experience' : `experience.${'bc'.charAt(slot - 1)}`);

/** The keys of one slot's people. */
export const keysOf = (slot: number) => {
  const p = slotKey(slot);
  return { owner: `${p}.owner`, head: `${p}.head`, peer: `${p}.peer`, reports: [1, 2, 3, 4].map((n) => `${p}.${String(n).padStart(2, '0')}`) } as const;
};
/** The sentinel standing for the owner of a slot in every row: `ownerDemoSql` swaps it for a read of the person. */
export const ownerSentinel = (slot: number): string => seedId('person', keysOf(slot).owner);

/** What marks an owner, read at run time: `ensureBootstrapAdmin` writes an `hr_admin` grant whose approval says 'bootstrap_admin'; the seed's grants do not. */
export const OWNER_MARKER = (person: string): string =>
  `EXISTS (SELECT 1 FROM role_grant g JOIN approval a ON a.id = g.approval_id WHERE g.person_id = ${person} AND g.role = 'hr_admin' AND a.decided_reason_code = 'bootstrap_admin')`;

/** Read by CI before the files are made (a count and a date: safe to log): how many owner accounts the database holds, and the day the base seed was made for. */
export const OWNER_COUNT_SQL = `SELECT count(*) AS n FROM person p WHERE ${OWNER_MARKER('p.id')}`;
/** The seed stamps each data key it makes at 09:00 IST on its as-of day (db/tools/seed.mjs); the demo must be dated from that day, not from today. */
export const BASE_AS_OF_SQL = "SELECT substr(created_at, 1, 10) AS d FROM data_key WHERE key_id = 'dk2026' AND created_at LIKE '%T03:30:00.000Z'";

/** The subquery that stands for the owner of `slot`. */
export const ownerSubquery = (slot: number): string => `(SELECT p.id FROM person p WHERE ${OWNER_MARKER('p.id')} ORDER BY p.created_at, p.id LIMIT 1 OFFSET ${slot})`;

// ---- the people ---------------------------------------------------------------------------------------------------------------------------------------

interface TeamPerson {
  readonly spec: PersonSpec;
  readonly joined: string;
}

function teamOf(slot: number): TeamPerson[] {
  const k = keysOf(slot);
  const letter = SLOT_LETTER[slot] ?? '';
  const nn = (n: number) => String(n).padStart(2, '0');
  const joined = (key: string) => isoDate(parseIsoDate('2023-01-02') + (hashOf(`owner-joined|${key}`) % 1000));
  const spec = (key: string, number: string, name: string, designation: string, manager: string | undefined): TeamPerson => ({
    spec: { key, number, name, designation, dept: 'people', ...(manager === undefined ? {} : { manager }), type: 'employee' },
    joined: joined(key),
  });
  const designations = ['People Operations Associate', 'People Operations Associate', 'HR Coordinator', 'Onboarding Specialist'];
  return [
    spec(k.head, `SYN-E${slot}01`, `Employee Experience Head${letter}`, 'Head of Employee Experience', undefined),
    spec(k.peer, `SYN-E${slot}02`, `Employee Experience Admin${letter}`, 'HR Admin', k.head),
    ...k.reports.map((key, i) => spec(key, `SYN-E${slot}1${i + 1}`, `Employee Experience${letter} ${nn(i + 1)}`, designations[i] ?? 'HR Coordinator', k.owner)),
  ];
}

const dayOf = (iso: string): DayNumber => parseIsoDate(iso);

/** `base` with the slot's people added: the same ids, lines and lookups, for the writers that read an `Org`. */
function facade(base: Org, slot: number): Org {
  const k = keysOf(slot);
  const team = teamOf(slot);
  const mine = new Map<string, SeedPerson>();
  const lines = new Map<string, string>();
  const add = (t: TeamPerson, status: SeedPerson['status'] = 'active') => {
    mine.set(t.spec.key, { spec: t.spec, id: base.id(t.spec.key), status, joinedOn: t.joined, exitedOn: null, onNoticeSince: null });
    if (t.spec.manager !== undefined) lines.set(t.spec.key, t.spec.manager);
  };
  const ownerSpec: PersonSpec = { key: k.owner, number: `SYN-E${slot}00`, name: `HR Admin${SLOT_LETTER[slot] ?? ''}`, designation: 'HR Admin', dept: 'people', manager: k.head, type: 'employee' };
  add({ spec: ownerSpec, joined: OWNER_JOINED });
  for (const t of team) add(t);
  const get = (key: string): SeedPerson => mine.get(key) ?? base.get(key);
  return {
    ...base,
    people: [...mine.values()],
    get,
    managerOn: (key, day) => (mine.has(key) ? lines.get(key) : base.managerOn(key, day)),
  };
}

// ---- the plans -----------------------------------------------------------------------------------------------------------------------------------------

/** Goals: the owner's and the reports'. Each person's weights add to 100 in a quarter. The first quarter of each list is the current one. */
function goalPlans(slot: number) {
  const k = keysOf(slot);
  const [r1, r2, r3, r4] = k.reports as readonly [string, string, string, string];
  const now: GoalPlan[] = [
    {
      person: k.owner,
      title: 'Run the half-year review cycle on time',
      weight: 60,
      description: 'Every self review and manager assessment in before calibration.',
      keyResults: [
        kr('Self reviews submitted', 'percent', 0, 100, 94, 'fast'),
        kr('Manager assessments written', 'percent', 0, 100, 68, 'late', { status: 'at_risk', note: 'Two managers are still waiting for their team to finish.' }),
      ],
    },
    {
      person: k.owner,
      title: 'Clear the open record corrections',
      weight: 40,
      keyResults: [kr('Open corrections', 'number', 25, 0, 5, 'fast', { unit: 'corrections', wobbles: true }), kr('Days to close a correction', 'number', 6, 2, 3, 'fast', { unit: 'days', wobbles: true })],
    },
    { person: r1, title: 'Answer employee questions within a day', weight: 100, keyResults: [kr('Questions answered within a day', 'percent', 60, 95, 91, 'fast')] },
    {
      person: r2,
      title: 'Keep the people records correct',
      weight: 60,
      keyResults: [kr('Records verified', 'percent', 40, 100, 78, 'steady')],
    },
    {
      person: r2,
      title: 'Prepare the onboarding pack',
      weight: 40,
      keyResults: [kr('Pack sections drafted', 'number', 0, 10, 4, 'stall', { status: 'at_risk', unit: 'sections', note: 'The legal review of two sections has not started.' })],
    },
    { person: r3, title: 'Run the new joiner welcome calls', weight: 100, keyResults: [kr('Welcome calls held', 'number', 0, 20, 13, 'steady', { unit: 'calls', quiet: 20 })] },
    {
      person: r4,
      title: 'Tidy the benefits records',
      weight: 100,
      keyResults: [kr('Records reconciled', 'percent', 0, 100, 35, 'late', { status: 'off_track', note: 'Waiting for the provider’s data export.' })],
    },
  ];
  const last: GoalPlan[] = [
    {
      person: k.owner,
      title: 'Prepare the review cycle',
      weight: 60,
      keyResults: [kr('Set-up steps done', 'number', 0, 10, 8, 'steady', { unit: 'steps' }), kr('People records checked', 'percent', 50, 100, 91, 'fast')],
    },
    { person: k.owner, title: 'Hold the monthly onboarding sessions', weight: 40, keyResults: [kr('Sessions held', 'number', 0, 3, 3, 'steady', { unit: 'sessions' })] },
    { person: r1, title: 'Write the leave policy FAQ', weight: 100, keyResults: [kr('FAQ entries published', 'number', 0, 30, 27, 'steady', { unit: 'entries' })] },
    { person: r2, title: 'Verify the contractor records', weight: 100, keyResults: [kr('Records verified', 'percent', 0, 100, 82, 'steady')] },
    { person: r3, title: 'Refresh the joiner checklist', weight: 100, keyResults: [kr('Checklist items rewritten', 'number', 0, 14, 8, 'late', { unit: 'items' })] },
    { person: r4, title: 'Archive the old exit files', weight: 100, keyResults: [kr('Files archived', 'number', 0, 200, 96, 'late', { unit: 'files' })] },
  ];
  const earlier: GoalPlan[] = [
    { person: k.owner, title: 'Tidy the onboarding checklist', weight: 100, keyResults: [kr('Steps rewritten', 'number', 0, 12, 7, 'steady', { unit: 'steps' }), kr('New joiners using it', 'percent', 0, 100, 60)] },
    { person: r1, title: 'Set up the shared HR inbox', weight: 100, keyResults: [kr('Inbox rules agreed', 'number', 0, 8, 6, 'fast', { unit: 'rules' })] },
    { person: r2, title: 'Check the leaver records', weight: 100, keyResults: [kr('Records checked', 'percent', 0, 100, 74, 'steady')] },
    { person: r3, title: 'Collect the exit survey answers', weight: 100, keyResults: [kr('Surveys collected', 'number', 0, 25, 11, 'late', { unit: 'surveys' })] },
  ];
  const drafts: DraftPlan[] = [
    { person: k.owner, title: "Prepare next half's review cycle", keyResult: 'Set-up steps done', target: 10, unit: 'steps', approval: 'draft' },
    { person: r1, title: 'Pilot the onboarding checklist in two teams', keyResult: 'Teams piloting it', target: 2, unit: 'teams', approval: 'submitted', ago: 2 },
    { person: r3, title: 'Answer the benefits questions in one place', keyResult: 'Questions moved to the shared page', target: 15, unit: 'questions', approval: 'submitted', ago: 1 },
    { person: r4, title: 'Reconcile the insurance records', keyResult: 'Records reconciled', target: 120, unit: 'records', approval: 'returned', ago: 6, note: 'Say how you will check the records, then send it again.' },
  ];
  return { now, last, earlier, drafts };
}

interface TargetPlan extends TargetShape {
  /** The share of the target that the entries add up to on 10 Dec (a sum), or the latest entry as a share of it (a level): behind is 66% or less of a sum. */
  readonly share: number;
}
const target = (person: string, metric: string, unit: TargetShape['unit'], aggregation: TargetShape['aggregation'], cadence: TargetShape['cadence'], goal: number, share: number): TargetPlan => ({
  person,
  metric,
  unit,
  direction: 'higher',
  aggregation,
  cadence,
  target: goal,
  share,
});

function targetPlans(slot: number) {
  const k = keysOf(slot);
  const [r1, r2, r3, r4] = k.reports as readonly [string, string, string, string];
  const now: TargetPlan[] = [
    target(k.owner, 'Employee questions closed', 'number', 'sum', 'monthly', 90, 0.85),
    target(k.owner, 'Onboarding done in five days', 'percent', 'latest', 'monthly', 95, 0.96),
    target(k.owner, 'Record corrections closed', 'number', 'sum', 'monthly', 40, 0.5), // behind pace
    target(r1, 'Employee questions closed', 'number', 'sum', 'weekly', 60, 0.9),
    target(r2, 'Records verified', 'number', 'sum', 'weekly', 120, 0.8),
    target(r3, 'Welcome calls held', 'number', 'sum', 'weekly', 20, 0.7),
    target(r4, 'Records reconciled', 'number', 'sum', 'weekly', 100, 0.45), // behind pace
  ];
  /** [person, metric, target, share reached] for the two closed quarters. */
  const closed: readonly [string, string, number, number][] = [
    [k.owner, 'Record corrections closed', 36, 33 / 36],
    [k.owner, 'Employee questions closed', 80, 0.88],
    [r1, 'Employee questions closed', 55, 0.92],
    [r2, 'Records verified', 100, 0.84],
    [r3, 'Welcome calls held', 18, 0.78],
    [r4, 'Records reconciled', 90, 0.62],
  ];
  return { now, closed };
}

// ---- the writer ----------------------------------------------------------------------------------------------------------------------------------------

const GRADES_H1: Readonly<Record<string, Grade>> = { owner: 'exceeds', r1: 'exceeds', r2: 'meets', r3: 'meets', r4: 'partially_meets' };

/** Everything for one owner slot, written through `w`. Returns the raw statements the ops cannot say (the owner's own row). */
function writeSlot(w: SeedWriter, base: Org, slot: number): string[] {
  const k = keysOf(slot);
  const org = facade(base, slot);
  const A = org.asOf;
  const at = (day: DayNumber, hh: number, mm = 0) => ist(day, hh, mm);
  const from = dayOf(TEAM_FROM);
  const sentinel = ownerSentinel(slot);
  const team = teamOf(slot);
  const letter = SLOT_LETTER[slot] ?? '';
  const deptId = seedId('org_unit', 'department', slotKey(slot));
  const id = org.id;

  // --- the department, its head, the people and their lines -------------------------------------------------------------------------------------------
  w.insert('org_unit', { id: deptId, kind: 'department', name: `Employee Experience${letter}`, parent_id: base.companyId, hr_system_id: null, source: 'app', created_at: at(from, 11), updated_at: at(from, 11) });
  const change = (key: string) => seedId('team_change', 'joiner', key);
  const joinerChange = (t: TeamPerson, by: string, role: 'manager' | 'hr_admin', managerKey?: string) => {
    const joined = dayOf(t.joined);
    w.insert('team_change', {
      id: change(t.spec.key),
      kind: 'joiner',
      subject_person_id: id(t.spec.key),
      requested_by_person_id: id(by),
      requested_by_role: role,
      to_manager_person_id: managerKey === undefined ? null : id(managerKey),
      to_department_id: deptId,
      effective_on: t.joined,
      details_json: '{}',
      state: 'applied',
      applied_at: at(joined, 9),
      created_at: at(joined - 3, 10),
      updated_at: at(joined, 9),
    });
  };
  const personRows = (t: TeamPerson) => {
    const s = t.spec;
    const created = at(dayOf(t.joined) - 3, 11);
    w.insert('person', {
      id: id(s.key),
      hr_system_id: null,
      employee_number: s.number,
      work_email: emailOf(s.key),
      display_name: s.name,
      designation: s.designation,
      designation_key: s.designation.trim().toLowerCase(),
      department_id: deptId,
      employment_type: 'employee',
      joined_on: t.joined,
      exited_on: null,
      on_notice_since: null,
      status: 'active',
      source_hash: null,
      created_via: 'hr',
      created_at: created,
      updated_at: created,
    });
    w.insert('identity_link', { person_id: id(s.key), google_sub: `seed-sub-${s.key}`, bound_email: emailOf(s.key), state: 'active', bound_at: at(dayOf(t.joined), 9), created_at: created, updated_at: created });
    w.insert('person_ref', { ref: seedId('person_ref', s.key), person_id: id(s.key), created_at: created });
  };
  const history = (personKey: string, joined: string, designation: string, changeId: string | null) => {
    const common = { person_id: id(personKey), valid_to: null, import_batch_id: null, team_change_id: changeId };
    const attr = (attribute: string, value: string) =>
      w.insert('person_attribute_history', { id: seedId('person_attribute_history', personKey, attribute, joined), attribute, value, valid_from: joined, created_at: at(dayOf(joined), 11), ...common });
    attr('designation_key', designation.trim().toLowerCase());
    attr('department_id', deptId);
    attr('employment_type', 'employee');
    attr('status', 'active');
  };
  const lineRows = (personKey: string, managerKey: string, changeId: string) => {
    w.insert('reporting_line', {
      id: seedId('reporting_line', personKey, TEAM_FROM),
      person_id: id(personKey),
      manager_person_id: id(managerKey),
      kind: 'primary',
      valid_from: TEAM_FROM,
      valid_to: null,
      voided_at: null,
      source: 'manager',
      import_batch_id: null,
      team_change_id: changeId,
      reason_code: null,
      created_at: at(from, 11),
    });
  };
  const membership = (personKey: string, changeId: string, by: string) =>
    w.insert('person_org_unit', {
      id: seedId('person_org_unit', personKey, 'department', TEAM_FROM),
      person_id: id(personKey),
      org_unit_id: deptId,
      kind: 'department',
      valid_from: TEAM_FROM,
      valid_to: null,
      source: 'hr',
      import_batch_id: null,
      team_change_id: changeId,
      set_by_person_id: id(by),
      created_at: at(from, 11),
    });

  // the new people first (a line needs both ends), the owner's own row last of them
  for (const t of team) personRows(t);
  for (const t of team) joinerChange(t, k.owner, 'hr_admin', t.spec.manager);
  w.insert('org_unit_head', { id: seedId('org_unit_head', slotKey(slot)), org_unit_id: deptId, head_person_id: id(k.head), valid_from: TEAM_FROM, valid_to: null, source: 'hr', created_at: at(from, 11) });
  for (const t of team) {
    const joined = t.joined;
    const changeId = change(t.spec.key);
    w.insert('employment_period', { id: seedId('employment_period', t.spec.key, joined), person_id: id(t.spec.key), joined_on: joined, exited_on: null, hr_system_id: null, import_batch_id: null, team_change_id: changeId, created_at: at(dayOf(joined), 9) });
    history(t.spec.key, joined, t.spec.designation, changeId);
    membership(t.spec.key, changeId, k.owner);
    if (t.spec.manager !== undefined) lineRows(t.spec.key, t.spec.manager, changeId);
  }
  // the owner: a line to the head (an HR correction, as `provisionPerson` records one), their department and the attributes of their history
  const ownerChange = seedId('team_change', 'hr_correction', k.owner);
  w.insert('team_change', {
    id: ownerChange,
    kind: 'hr_correction',
    subject_person_id: id(k.owner),
    requested_by_person_id: id(k.owner),
    requested_by_role: 'hr_admin',
    to_manager_person_id: id(k.head),
    to_department_id: deptId,
    effective_on: TEAM_FROM,
    details_json: '{"field":"primary_manager"}',
    reason_code: 'line_error',
    state: 'applied',
    applied_at: at(from, 9),
    created_at: at(from, 9),
    updated_at: at(from, 9),
  });
  w.insert('reporting_line', {
    id: seedId('reporting_line', k.owner, TEAM_FROM),
    person_id: id(k.owner),
    manager_person_id: id(k.head),
    kind: 'primary',
    valid_from: TEAM_FROM,
    valid_to: null,
    voided_at: null,
    source: 'hr_correction',
    import_batch_id: null,
    team_change_id: ownerChange,
    reason_code: null,
    created_at: at(from, 9),
  });
  membership(k.owner, ownerChange, k.owner);
  history(k.owner, TEAM_FROM, 'HR Admin', ownerChange);
  // today's primary graph: each ancestor of each person (the self row of a new person; the owner has theirs from the sign-in)
  const chain = (key: string): string[] => {
    const out: string[] = [];
    for (let m = org.managerOn(key, A); m !== undefined; m = org.managerOn(m, A)) out.push(m);
    return out;
  };
  for (const t of team) w.insert('org_ancestor', { ancestor_id: id(t.spec.key), descendant_id: id(t.spec.key), depth: 0 });
  for (const key of [k.owner, ...team.map((t) => t.spec.key)]) {
    for (const [depth, m] of chain(key).entries()) w.insert('org_ancestor', { ancestor_id: id(m), descendant_id: id(key), depth: depth + 1 });
  }
  // the owner's row: guarded fills (the department, the designation) bump the version like every other change
  w.link('person', sentinel, 'department_id', deptId, at(A, 9));
  w.link('person', sentinel, 'designation', 'HR Admin', at(A, 9));
  w.link('person', sentinel, 'designation_key', 'hr admin', at(A, 9));

  // --- goals --------------------------------------------------------------------------------------------------------------------------------------------
  const q = quarterOf(A);
  const last = quarterOf(A, 1);
  const earlier = quarterOf(A, 2);
  const { goal, weights } = goalWriter(w, org);
  const plans = goalPlans(slot);
  const counter = new Map<string, number>();
  const next = (person: string, era: string): number => {
    const key = `${era}|${person}`;
    const n = counter.get(key) ?? 0;
    counter.set(key, n + 1);
    return n;
  };
  for (const plan of plans.now) {
    const n = next(plan.person, 'now');
    goal(plan, n, q, false, { parent: parentOf(org, plan.person, n) });
  }
  for (const plan of plans.last) goal(plan, next(plan.person, 'last'), last, true);
  for (const plan of plans.earlier) goal(plan, next(plan.person, 'earlier'), earlier, true, { era: 'earlier' });
  writeDrafts(w, org, plans.drafts);
  for (const [key, sum] of weights) if (sum !== 100) throw new Error(`owner demo: ${key} has goal weights adding to ${sum}, not 100`);

  // --- targets ------------------------------------------------------------------------------------------------------------------------------------------
  const write = targetWriter(w, org);
  const elapsed = Math.min(1, (A - q.from + 1) / (q.to - q.from + 1));
  const tplans = targetPlans(slot);
  for (const t of tplans.now) {
    const frac = t.aggregation === 'sum' ? Math.min(1.2, (t.share * elapsed) / REFERENCE_ELAPSED) : t.share;
    write(t, Math.round(t.target * frac), q, `now.${t.person}.${t.metric}`, 0);
  }
  for (const [person, metric, goalValue, share] of tplans.closed) {
    const plain: TargetShape = { person, metric, unit: 'number', direction: 'higher', aggregation: 'sum', cadence: person === k.owner ? 'monthly' : 'weekly', target: goalValue };
    write(plain, Math.round(goalValue * share), last, `last.${person}.${metric}`, 0);
    const h = hashOf(`earlier-target|${person}|${metric}`);
    const reached = Math.min(1.05, Math.max(0.35, share * (0.7 + (h % 60) / 100)));
    const earlierGoal = Math.round(goalValue * 0.92);
    write({ ...plain, target: earlierGoal }, Math.round(earlierGoal * reached), earlier, `earlier.${person}.${metric}`, 0);
  }

  // --- 1:1s: the owner with each report, and the head with the owner -------------------------------------------------------------------------------------
  const cadences: Cadence[] = ['weekly', 'fortnightly', 'fortnightly', 'monthly'];
  const pairs = [
    ...k.reports.map((r, i) => ({ organizer: k.owner, participant: r, cadence: cadences[i] as Cadence, light: false })),
    { organizer: k.head, participant: k.owner, cadence: 'monthly' as Cadence, light: false },
  ];
  const meetings: PairPlan[] = pairs.map((pair, i) => planPair(pair, 40 + slot * 8 + i, A));
  writeMeetings(w, org, A, at, meetings);

  // --- feedback -----------------------------------------------------------------------------------------------------------------------------------------
  const { request, given } = feedbackWriters(w, org, A, at);
  const n = (s: string) => `${k.owner}.${s}`;
  const reviewer = (key: string, relationship: Reviewer['relationship'], state: Reviewer['state']): Reviewer => ({ key, relationship, state });
  // a released 360 about the owner: the head, the four reports and the peer answered, and so did they
  request(n('released'), k.owner, k.head, 'Feedback for HR Admin', 'released', 'anonymous', A - 26, A - 12, [
    reviewer(k.owner, 'self', 'submitted'),
    reviewer(k.head, 'manager', 'submitted'),
    ...k.reports.map((r) => reviewer(r, 'report', 'submitted')),
    reviewer(k.peer, 'peer', 'submitted'),
  ]);
  // each report has a released 360 from the owner, a note given to a colleague, and a request about them that the owner has not answered yet
  const [r1, r2, r3, r4] = k.reports as readonly [string, string, string, string];
  const around = (i: number, by: number): string => k.reports[(i + by) % k.reports.length] as string;
  for (const [i, key] of k.reports.entries()) {
    const name = org.get(key).spec.name;
    request(n(`released-${key}`), key, k.owner, `Feedback for ${name}`, 'released', 'named', A - 28 - i, A - 14 - i, [
      reviewer(key, 'self', 'submitted'),
      reviewer(k.owner, 'manager', 'submitted'),
      reviewer(around(i, 1), 'peer', 'submitted'),
      reviewer(around(i, 2), 'peer', 'submitted'),
    ]);
    given(n(`given-${key}`), around(i, 1), key, 'peer', true, A - 4 - i, 'Thank you for taking the time to walk me through that change.');
  }
  // feedback the owner still owes: two requests about a report, one a little late
  request(n('asked-1'), r1, r1, `Feedback for ${org.get(r1).spec.name}`, 'open', 'anonymous', A - 5, A + 8, [
    reviewer(k.owner, 'manager', 'pending'),
    reviewer(r2, 'peer', 'submitted'),
    reviewer(r3, 'peer', 'pending'),
  ]);
  request(n('asked-3'), r3, r3, `Feedback for ${org.get(r3).spec.name}`, 'open', 'anonymous', A - 12, A - 1, [
    reviewer(k.owner, 'manager', 'pending'),
    reviewer(r1, 'peer', 'submitted'),
    reviewer(r4, 'peer', 'pending'),
  ]);
  // one the owner asked for, with answers still coming in
  request(n('owner-asked'), r2, k.owner, `Feedback for ${org.get(r2).spec.name}`, 'open', 'named', A - 9, A + 5, [
    reviewer(r2, 'self', 'submitted'),
    reviewer(r1, 'peer', 'submitted'),
    reviewer(r4, 'peer', 'pending'),
    reviewer(k.peer, 'peer', 'pending'),
  ]);
  // notes given unasked: by the owner to two reports, and to the owner by a report
  given(n('given-1'), r1, k.owner, 'manager', true, A - 6, 'The coverage you kept on the shared inbox this month made the next handover much calmer.');
  given(n('given-2'), r3, k.owner, 'manager', false, A - 12, 'Please raise blockers in the channel earlier; people want to help.');
  given(n('given-up'), k.owner, r2, 'report', true, A - 8, 'The weekly notes make it easy to know what is expected of us.');
  writeFeedbackHistory(w, org);

  // --- reviews: H1 closed with the published grades, and this half's in calibration for the owner's reports ----------------------------------------------
  const half = halfOf(A);
  const before = halfOf(A, 1);
  const prevCycle = seedId('ws_review_cycle', 'previous');
  const currentCycle = seedId('ws_review_cycle', 'current');
  const sealWords = (reviewId: string, column: 'self_ct' | 'manager_ct' | 'promotion_note_ct', value: unknown, on: DayNumber) =>
    w.fill('ws_review', reviewId, column, sealedRow('ws_review', column, reviewId, 1, typeof value === 'string' ? value : JSON.stringify(value), isoDate(on)), 'content');
  const grades: readonly (readonly [string, string, Grade])[] = [
    [k.owner, k.head, GRADES_H1.owner as Grade],
    [r1, k.owner, GRADES_H1.r1 as Grade],
    [r2, k.owner, GRADES_H1.r2 as Grade],
    [r3, k.owner, GRADES_H1.r3 as Grade],
    [r4, k.owner, GRADES_H1.r4 as Grade],
  ];
  for (const [subject, manager, grade] of grades) {
    const reviewId = seedId('ws_review', 'previous', subject);
    const published = at(before.to + 20, 12);
    w.insert('ws_review', {
      id: reviewId,
      cycle_id: prevCycle,
      subject_person_id: id(subject),
      manager_person_id: id(manager),
      self_submitted_at: at(before.to + 10, 12),
      manager_submitted_at: at(before.to + 16, 12),
      proposed_grade: grade,
      final_grade: grade,
      published_at: published,
      acknowledged_at: at(before.to + 23, 10),
      created_at: at(before.from + 7, 10),
      updated_at: published,
    });
    sealWords(reviewId, 'self_ct', selfReview(subject, grade), before.to + 10);
    sealWords(reviewId, 'manager_ct', managerAssessment(subject, grade, null, false), before.to + 16);
  }
  const proposals: readonly (readonly [string, Grade, Potential, boolean])[] = [
    [r1, 'meets', 'medium', true],
    [r2, 'exceeds', 'high', false],
  ];
  const created = at(Math.min(half.from + 7, A - 20), 10);
  for (const [subject, grade, potential, calibrated] of proposals) {
    const reviewId = seedId('ws_review', 'current', subject);
    const promote = recommendsPromotion(subject, grade, potential);
    w.insert('ws_review', {
      id: reviewId,
      cycle_id: currentCycle,
      subject_person_id: id(subject),
      manager_person_id: id(k.owner),
      self_submitted_at: at(A - 8, 12),
      manager_submitted_at: at(A - 3, 12),
      proposed_grade: grade,
      proposed_potential: potential,
      promotion_recommended: promote ? 1 : 0,
      final_grade: calibrated ? grade : null,
      final_potential: calibrated ? potential : null,
      created_at: created,
      updated_at: at(A, 9),
    });
    sealWords(reviewId, 'self_ct', selfReview(subject, grade), A - 8);
    const assessment = managerAssessment(subject, grade, potential, promote);
    sealWords(reviewId, 'manager_ct', assessment, A - 3);
    if (promote) sealWords(reviewId, 'promotion_note_ct', assessment.promotionNote, A - 3);
  }
  // two still wait on the owner: the self review is in, the manager's assessment is not
  for (const subject of [r3, r4]) {
    const reviewId = seedId('ws_review', 'current', subject);
    w.insert('ws_review', {
      id: reviewId,
      cycle_id: currentCycle,
      subject_person_id: id(subject),
      manager_person_id: id(k.owner),
      self_submitted_at: at(A - 7, 12),
      manager_submitted_at: null,
      created_at: created,
      updated_at: at(A - 7, 12),
    });
    sealWords(reviewId, 'self_ct', selfReview(subject, null), A - 7);
  }

  // --- the owner's own row, where a plain UPDATE says it better than a fill: the joining date, which the first sign-in set to that day -----------------------
  return [
    `UPDATE person SET joined_on = ${literal(OWNER_JOINED)}, updated_at = ${literal(at(A, 9))}, version = version + 1 WHERE id = ${literal(sentinel)} AND joined_on > ${literal(OWNER_JOINED)};`,
    `UPDATE employment_period SET joined_on = ${literal(OWNER_JOINED)} WHERE person_id = ${literal(sentinel)} AND exited_on IS NULL AND joined_on > ${literal(OWNER_JOINED)};`,
  ];
}

// ---- the whole demo -------------------------------------------------------------------------------------------------------------------------------------

export interface OwnerDemoOptions {
  /** The base seed's as-of day (`YYYY-MM-DD`): the owner's data is dated from it, so every figure agrees with the personas'. */
  readonly asOf: string;
  /** How many owner accounts the database holds (1 to MAX_OWNERS): each gets a team of its own. */
  readonly owners: number;
}

export interface OwnerDemo {
  readonly asOf: string;
  readonly owners: number;
  readonly ops: readonly Op[];
  /** Statements the ops cannot say, in the plain tier. */
  readonly extra: readonly string[];
}

export async function buildOwnerDemo(options: OwnerDemoOptions): Promise<OwnerDemo> {
  const { asOf, owners } = options;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error(`owner demo: as-of is not a date: ${asOf}`);
  if (!Number.isInteger(owners) || owners < 1 || owners > MAX_OWNERS) throw new Error(`owner demo: owners must be 1 to ${MAX_OWNERS}`);
  const goLive = goLiveFile();
  const scratch = new SeedWriter();
  const base = writeOrg(scratch, { asOf: parseIsoDate(asOf), goLiveFileSha256: await sha256Hex(goLive.text), goLiveFileNameSha256: await sha256Hex(goLive.name) });
  const w = new SeedWriter();
  const extra: string[] = [];
  for (let slot = 0; slot < owners; slot++) extra.push(...writeSlot(w, base, slot));
  return { asOf, owners, ops: w.ops, extra };
}

// ---- SQL ----------------------------------------------------------------------------------------------------------------------------------------------------

/**
 * The guards every file starts with (the same `batch_guard` as the seed's). They are what keeps this off production, whatever is run against it: production is
 * never seeded, so it holds none of the seed's rows. And without an owner who has signed in there is nobody to give a history to.
 */
export function ownerDemoGuards(owners: number): string[] {
  const person = (key: string) => `(SELECT 1 FROM person WHERE id = ${literal(seedId('person', key))} AND work_email = ${literal(`${key}@${SEED_EMAIL_DOMAIN}`)})`;
  const row = (table: string, key: string) => `(SELECT 1 FROM ${table} WHERE id = ${literal(key)})`;
  return [
    `INSERT INTO batch_guard SELECT 'owner_demo_needs_seed' WHERE NOT (EXISTS ${person('people.hr.admin.a')} AND EXISTS ${person('tech.manager.a')} AND EXISTS ` +
      `${row('ws_review_cycle', seedId('ws_review_cycle', 'current'))} AND EXISTS ${row('ws_review_cycle', seedId('ws_review_cycle', 'previous'))} AND EXISTS ` +
      `${row('ws_objective', companyGoalId(0))} AND EXISTS ${row('ws_objective', departmentGoalId('people', 0))});`,
    `INSERT INTO batch_guard SELECT 'owner_demo_no_owner' WHERE (SELECT count(*) FROM person p WHERE ${OWNER_MARKER('p.id')}) < ${owners};`,
  ];
}

/** `text` with each slot's sentinel (quoted) replaced by the read of that owner. Throws if one is left or the text holds a sentinel unquoted. */
export function substituteOwners(text: string, owners: number): string {
  let out = text;
  for (let slot = 0; slot < owners; slot++) out = out.replaceAll(`'${ownerSentinel(slot)}'`, ownerSubquery(slot));
  for (let slot = 0; slot < MAX_OWNERS; slot++) if (out.includes(ownerSentinel(slot))) throw new Error('owner demo: a sentinel was left in the SQL');
  return out;
}

export interface OwnerDemoSealer {
  readonly seal: SealFn;
  readonly header: readonly string[];
}

/** The content tier's file, sealed: the guards, the data keys the sealer says, then the sealed rows. */
export async function ownerDemoContent(demo: OwnerDemo, sealer: OwnerDemoSealer): Promise<string[]> {
  const rows = await tierStatements(demo.ops, 'content', sealer.seal);
  return [...ownerDemoGuards(demo.owners), ...sealer.header, ...rows].map((s) => substituteOwners(s, demo.owners));
}

/** The plain tier's file: the guards, the rows, then the owner's own row (async only because the shared builder is). */
export async function ownerDemoPlain(demo: OwnerDemo): Promise<string[]> {
  const rows = await tierStatements(demo.ops, 'plain');
  return [...ownerDemoGuards(demo.owners), ...rows, ...demo.extra].map((s) => substituteOwners(s, demo.owners));
}

// ---- the target the CLI may write to -----------------------------------------------------------------------------------------------------------------

/**
 * The CLI's refusal on production: the target must be the staging environment's database `pms-staging`, and wrangler.toml must say that `[env.staging]`'s
 * database is that one and the default environment's (production's) is another. Fails closed: a file it cannot read is a refusal.
 */
export function assertStagingTarget(target: { readonly env: string; readonly database: string }, wranglerToml: string): void {
  if (target.env !== 'staging') throw new Error(`owner demo: refused: the environment is "${target.env}", not staging`);
  if (target.database !== 'pms-staging') throw new Error(`owner demo: refused: the database is "${target.database}", not pms-staging`);
  const dbName = (header: RegExp): string | undefined => {
    const lines = wranglerToml.split('\n');
    const at = lines.findIndex((l) => header.test(l.trim()));
    if (at < 0) return undefined;
    for (const line of lines.slice(at + 1)) {
      const t = line.trim();
      if (t.startsWith('[')) break;
      const m = /^database_name\s*=\s*"([^"]+)"/.exec(t);
      if (m) return m[1];
    }
    return undefined;
  };
  const staging = dbName(/^\[\[env\.staging\.d1_databases\]\]$/);
  const production = dbName(/^\[\[d1_databases\]\]$/);
  if (staging !== 'pms-staging') throw new Error('owner demo: refused: wrangler.toml does not name pms-staging for the staging environment');
  if (production === undefined || production === 'pms-staging') throw new Error('owner demo: refused: wrangler.toml does not name a separate production database');
}
