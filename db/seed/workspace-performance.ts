// The workspace's performance demo data (the Goals, Targets, Reviews, Home and My team screens): goals with key results and progress
// updates, targets with entries, and a review cycle for the current half beside an older closed one with published grades, for a few
// people of the teams the manager personas manage (Tech Manager A, Product Manager A, Marketing Content Lead). Small, synthetic,
// deterministic and idempotent like every row of the seed: ids come from seedId, dates follow the as-of day, and the plain tier holds no
// free text: the reviews' own words (self review, manager's assessment, promotion note) are sealed in the content tier. Values are in thousandths, so 40000 is 40. Role labels only.
import { clockOf, closedOn, endStatus } from './closed-goals.ts';
import { seedId } from './ids.ts';
import type { Org } from './org.ts';
import { type Grade, managerAssessment, type Potential, QUESTION_LIST, recommendsPromotion, selfReview } from './review-text.ts';
import { type DayNumber, isoDate, isoWeekday, ist, parseIsoDate } from './time.ts';

/** The weekday on or before `day`: a due date is never a Saturday or a Sunday. */
const weekdayBefore = (day: DayNumber): DayNumber => (isoWeekday(day) > 5 ? day - (isoWeekday(day) - 5) : day);
import { parentOf, targetGoal } from './workspace-align.ts';
import { sealedRow, type SeedWriter } from './writer.ts';

type Status = 'on_track' | 'at_risk' | 'off_track';

interface GoalPlan {
  readonly title: string;
  /** What its one key result measures, in words of its own (the metric is a percent, 0 to 100). */
  readonly keyResult: string;
  readonly status: Status;
  /** Where its one key result stands, 0 to 100. */
  readonly progress: number;
  readonly weight: number;
  /** The key result has had no update for three weeks, so it shows as "not updated". */
  readonly stale?: boolean;
}

interface TargetPlan {
  readonly metric: string;
  /** Behind pace is a third of the way less than the quarter's share gone; ahead is a fifth more. */
  readonly pace: 'behind' | 'ahead';
}

export interface PersonPlan {
  readonly key: string;
  readonly goals: readonly GoalPlan[];
  /** A goal of the last quarter, closed, and what its one key result measured. */
  readonly closed?: string;
  readonly closedKeyResult?: string;
  /** Where the closed goal ended, 0 to 100 (85 when not said): near where the person stands now, so "vs last quarter" is a small change. */
  readonly closedProgress?: number;
  /** A goal of the quarter before that, closed, and where it ended: so the last quarter has an earlier one to compare with. */
  readonly earlier?: string;
  readonly earlierKeyResult?: string;
  readonly earlierProgress?: number;
  readonly targets: readonly TargetPlan[];
  /** A grade published in the older cycle. */
  readonly grade?: 'exceeds' | 'meets' | 'partially_meets';
}

export const PLANS: readonly PersonPlan[] = [
  {
    key: 'tech.engineer.07',
    goals: [
      { title: 'Cut the build time of the main service', keyResult: 'Builds finishing in under ten minutes', status: 'on_track', progress: 70, weight: 40 },
      { title: 'Make releases boring', keyResult: 'Releases shipped without a hotfix', status: 'at_risk', progress: 35, weight: 35, stale: true },
      { title: 'Mentor two newer engineers', keyResult: 'Mentoring sessions held as planned', status: 'on_track', progress: 50, weight: 25 },
    ],
    closed: 'Retire the old job runner',
    closedKeyResult: 'Jobs moved off the old runner',
    closedProgress: 58,
    earlier: 'Speed up the nightly jobs',
    earlierKeyResult: 'Nightly jobs done before the morning',
    earlierProgress: 73,
    targets: [
      { metric: 'Pull requests reviewed', pace: 'behind' },
      { metric: 'Incidents followed up', pace: 'ahead' },
    ],
    grade: 'exceeds',
  },
  {
    key: 'tech.engineer.01',
    goals: [
      { title: 'Move the reports to the new queue', keyResult: 'Reports running on the new queue', status: 'off_track', progress: 20, weight: 60 },
      { title: 'Write the runbook for the on-call week', keyResult: 'Runbook sections written and reviewed', status: 'on_track', progress: 80, weight: 40 },
    ],
    closed: 'Document the data model',
    closedKeyResult: 'Tables described in the data model guide',
    closedProgress: 46,
    earlier: 'Clear the support backlog',
    earlierKeyResult: 'Support tickets older than a month cleared',
    earlierProgress: 40,
    targets: [{ metric: 'Tickets closed', pace: 'ahead' }],
    grade: 'meets',
  },
  {
    key: 'tech.engineer.02',
    goals: [{ title: 'Raise test coverage of the billing module', keyResult: 'Billing code covered by automated tests', status: 'at_risk', progress: 40, weight: 100 }],
    targets: [{ metric: 'Pull requests reviewed', pace: 'behind' }],
  },
  {
    key: 'tech.engineer.03',
    goals: [
      { title: 'Ship the audit export', keyResult: 'Audit export checks passing', status: 'on_track', progress: 60, weight: 70 },
      { title: 'Reduce alert noise', keyResult: 'Alerts that need no action switched off', status: 'on_track', progress: 45, weight: 30 },
    ],
    targets: [],
  },
  {
    key: 'product.member.01',
    goals: [
      { title: 'Launch the self-serve onboarding flow', keyResult: 'Onboarding steps live for new accounts', status: 'at_risk', progress: 55, weight: 60 },
      { title: 'Interview ten customers', keyResult: 'Customer interviews held and written up', status: 'on_track', progress: 70, weight: 40, stale: true },
    ],
    closed: 'Map the current onboarding journey',
    closedKeyResult: 'Journey steps mapped and checked with customers',
    closedProgress: 68,
    earlier: 'Write the product brief',
    earlierKeyResult: 'Brief sections agreed with the team',
    earlierProgress: 81,
    targets: [{ metric: 'Customer interviews held', pace: 'ahead' }],
    grade: 'meets',
  },
  {
    key: 'product.member.02',
    goals: [{ title: 'Define the success measures for the new flow', keyResult: 'Success measures agreed with the team', status: 'on_track', progress: 65, weight: 100 }],
    targets: [],
  },
  {
    key: 'marketing.content.01',
    goals: [
      { title: 'Publish the quarterly content calendar', keyResult: 'Calendar slots with an owner and a date', status: 'on_track', progress: 75, weight: 50 },
      { title: 'Lift newsletter sign-ups', keyResult: 'Newsletter sign-ups against the aim', status: 'off_track', progress: 25, weight: 50 },
    ],
    closed: 'Refresh the brand guidelines',
    closedKeyResult: 'Guideline pages brought up to date',
    closedProgress: 54,
    earlier: 'Plan the autumn campaign',
    earlierKeyResult: 'Campaign tasks planned and scheduled',
    earlierProgress: 49,
    targets: [{ metric: 'Articles published', pace: 'behind' }],
    grade: 'partially_meets',
  },
  {
    key: 'marketing.content.02',
    goals: [{ title: 'Produce the customer story series', keyResult: 'Customer stories published', status: 'on_track', progress: 60, weight: 100 }],
    targets: [{ metric: 'Articles published', pace: 'ahead' }],
  },
];

/** Tech Manager A's own review, which the head of Tech has to write. */
const MANAGER_REVIEWED = 'tech.manager.a';

/** How many people the current cycle holds, and the grades 34 of them have been proposed (most meet; a few exceed or fall short). The other
 * six wait on their manager. No figure here repeats another on the Calibration screen (rule 5.3): 40 in the cycle, 34 with a grade, 12 final,
 * 6 waiting, 0 published. */
const CYCLE_SIZE = 40;
const PROPOSED: readonly Grade[] = [
  ...Array<Grade>(4).fill('outstanding'),
  ...Array<Grade>(9).fill('exceeds'),
  ...Array<Grade>(15).fill('meets'),
  ...Array<Grade>(5).fill('partially_meets'),
  'needs_improvement',
];
/** The potential leans with the grade. */
const POTENTIALS: Readonly<Record<Grade, readonly string[]>> = {
  outstanding: ['high', 'high', 'medium'],
  exceeds: ['high', 'medium', 'medium'],
  meets: ['medium', 'medium', 'low', 'high'],
  partially_meets: ['low', 'medium'],
  needs_improvement: ['low'],
};

const hashOf = (text: string): number => Number.parseInt(seedId('calibration', text).slice(0, 8), 16);

/** The 40 people of the current cycle, in the order their reviews are graded: the first 34 have a proposal, the last six wait. The seed's
 * own people and Tech Manager A are in it, then his other reports, then others of the three teams by name; each has a manager on the
 * as-of day. In grade order by a hash of the key, so the grades do not follow the names. */
function calibrationPeople(org: Org): string[] {
  // the heads, the head of People and the admin are in the cycle too (each reviewed by their own manager), so their Reviews page is not empty
  const keys = [...PLANS.map((p) => p.key), MANAGER_REVIEWED, 'tech.head', 'product.head', 'marketing.head', 'people.hr.sponsor', 'people.hr.admin.a'];
  const taken = new Set(keys);
  const eligible = org.people
    .filter((p) => !taken.has(p.spec.key) && p.status === 'active' && ['tech', 'product', 'marketing'].includes(p.spec.dept) && org.managerOn(p.spec.key, org.asOf) !== undefined)
    .sort((a, b) => a.spec.name.localeCompare(b.spec.name));
  const reports = eligible.filter((p) => org.managerOn(p.spec.key, org.asOf) === MANAGER_REVIEWED);
  const rest = eligible.filter((p) => !reports.includes(p));
  for (const p of [...reports, ...rest]) if (keys.length < CYCLE_SIZE) keys.push(p.spec.key);
  if (keys.length < CYCLE_SIZE) throw new Error(`seed: only ${keys.length} people for the current review cycle`);
  return keys.sort((a, b) => hashOf(a) - hashOf(b) || (a < b ? -1 : 1));
}

/** A cycle's questions: the contract (WsQuestionSet) needs at least one, or every read of the cycle fails to parse in the app. */
const QUESTIONS = JSON.stringify(QUESTION_LIST);

const SCALE = JSON.stringify([
  { key: 'outstanding', label: 'Outstanding', description: 'Well beyond what the role asks.', band: 'high', expectedShare: 10 },
  { key: 'exceeds', label: 'Exceeds expectations', description: 'Often beyond what the role asks.', band: 'high', expectedShare: 20 },
  { key: 'meets', label: 'Meets expectations', description: 'What the role asks, reliably.', band: 'medium', expectedShare: 50 },
  { key: 'partially_meets', label: 'Partially meets expectations', description: 'Some of what the role asks.', band: 'low', expectedShare: 15 },
  { key: 'needs_improvement', label: 'Needs improvement', description: 'Not yet what the role asks.', band: 'low', expectedShare: 5 },
]);

export interface Quarter {
  readonly key: string;
  readonly from: DayNumber;
  readonly to: DayNumber;
}

/** The calendar quarter that holds `day`, or the one `back` quarters before it. */
export function quarterOf(day: DayNumber, back = 0): Quarter {
  const iso = isoDate(day);
  const index = Number(iso.slice(0, 4)) * 4 + Math.floor((Number(iso.slice(5, 7)) - 1) / 3) - back;
  const first = (n: number) => parseIsoDate(`${Math.floor(n / 4)}-${String((n % 4) * 3 + 1).padStart(2, '0')}-01`);
  return { key: `${Math.floor(index / 4)}-Q${(index % 4) + 1}`, from: first(index), to: first(index + 1) - 1 };
}

/** The half-year that holds `day`, or the one before it. */
export function halfOf(day: DayNumber, back = 0): { name: string; from: DayNumber; to: DayNumber } {
  const iso = isoDate(day);
  const index = Number(iso.slice(0, 4)) * 2 + (Number(iso.slice(5, 7)) <= 6 ? 0 : 1) - back;
  const year = Math.floor(index / 2);
  const h = index % 2;
  return {
    name: `Half-year review, H${h + 1} ${year}`,
    from: parseIsoDate(`${year}-${h === 0 ? '01' : '07'}-01`),
    to: parseIsoDate(`${year}-${h === 0 ? '06-30' : '12-31'}`),
  };
}

export function writePerformance(w: SeedWriter, org: Org): void {
  const A = org.asOf;
  const q = quarterOf(A);
  const last = quarterOf(A, 1);
  const elapsed = Math.min(1, (A - q.from + 1) / (q.to - q.from + 1));
  const at = (day: DayNumber, hh: number, mm = 0) => ist(day, hh, mm);
  const managerOf = (key: string): string => org.get(key).spec.manager ?? 'tech.head';

  for (const plan of PLANS) {
    const person = org.id(plan.key);
    const manager = org.id(managerOf(plan.key));
    // A key result's first day: before the quarter began, and a month before today at the latest, so its updates and its silence both show
    const born = Math.min(q.from + 2, A - 30);

    for (const [n, goal] of plan.goals.entries()) {
      const objective = seedId('ws_objective', plan.key, n);
      const kr = seedId('ws_key_result', plan.key, n);
      w.insert('ws_objective', {
        id: objective,
        level: 'individual',
        owner_person_id: person,
        ...(parentOf(org, plan.key, n) === null ? {} : { parent_objective_id: parentOf(org, plan.key, n) }),
        title: goal.title,
        period_key: q.key,
        period_from: isoDate(q.from),
        period_to: isoDate(q.to),
        state: 'active',
        status: goal.status,
        weight: goal.weight,
        approval_state: 'approved',
        decided_by_person_id: manager,
        decided_at: at(born, 11),
        created_by_person_id: person,
        created_at: at(born, 10),
        updated_at: at(weekdayBefore(Math.max(born, A - (goal.stale ? 21 : 2))), 10),
      });
      const current = goal.progress * 1000;
      w.insert('ws_key_result', {
        id: kr,
        objective_id: objective,
        title: goal.keyResult,
        metric: 'percent',
        unit: '%',
        start_value: 0,
        target_value: 100000,
        current_value: current,
        weight: 1000,
        owner_person_id: person,
        ordinal: 0,
        created_at: at(born, 10),
        updated_at: at(weekdayBefore(Math.max(born, A - (goal.stale ? 21 : 2))), 10),
      });
      // updates over the weeks, rising to where it stands now; a stale one stops three weeks ago
      const offsets = goal.stale ? [49, 35, 21] : [49, 35, 21, 14, 7, 2];
      const days = offsets.map((o) => weekdayBefore(A - o)).filter((d) => d > born && d <= A);
      for (const [i, day] of days.entries()) {
        const share = (i + 1) / days.length;
        w.insert('ws_kr_update', {
          id: seedId('ws_kr_update', kr, i),
          key_result_id: kr,
          value: Math.round((current * share) / 1000) * 1000,
          status: goal.status,
          note: '',
          author_person_id: person,
          created_at: at(day, 15),
        });
      }
    }

    // a goal of the last quarter and one of the quarter before it, each closed and weighing the whole of its quarter
    for (const [tag, title, measure, ended, quarter] of [
      ['last', plan.closed, plan.closedKeyResult, plan.closedProgress, last],
      ['earlier', plan.earlier, plan.earlierKeyResult, plan.earlierProgress, quarterOf(A, 2)],
    ] as const) {
      if (title === undefined || measure === undefined) continue;
      const objective = seedId('ws_objective', plan.key, tag);
      const kr = seedId('ws_key_result', plan.key, tag);
      const born = quarter.from + 2 + (hashOf(`born|${plan.key}|${tag}`) % 4);
      const ending = endStatus(ended ?? 85);
      const madeRaw = clockOf(`made|${plan.key}|${tag}`);
      const made = { hh: 9 + ((madeRaw.hh - 9) % 5), mm: madeRaw.mm };
      const closedAt = clockOf(`closing|${plan.key}|${tag}`);
      const closedDay = closedOn(`${plan.key}|${tag}`, quarter.to, A);
      w.insert('ws_objective', {
        id: objective,
        level: 'individual',
        owner_person_id: person,
        title,
        period_key: quarter.key,
        period_from: isoDate(quarter.from),
        period_to: isoDate(quarter.to),
        state: 'closed',
        status: ending,
        weight: 100,
        approval_state: 'approved',
        decided_by_person_id: manager,
        decided_at: at(born, 11),
        created_by_person_id: person,
        created_at: at(born, made.hh, made.mm),
        updated_at: at(closedDay, closedAt.hh, closedAt.mm),
      });
      w.insert('ws_key_result', {
        id: kr,
        objective_id: objective,
        title: measure,
        metric: 'percent',
        unit: '%',
        start_value: 0,
        target_value: 100000,
        current_value: (ended ?? 85) * 1000,
        weight: 1000,
        owner_person_id: person,
        ordinal: 0,
        created_at: at(born, made.hh, Math.min(59, made.mm + 7)),
        updated_at: at(closedDay - 1, closedAt.hh, closedAt.mm),
      });
      w.insert('ws_kr_update', {
        id: seedId('ws_kr_update', kr, 0),
        key_result_id: kr,
        value: (ended ?? 85) * 1000,
        status: ending,
        note: '',
        author_person_id: person,
        created_at: at(quarter.to - 2 - (hashOf(`final|${plan.key}|${tag}`) % 6), closedAt.hh, closedAt.mm),
      });
    }

    for (const [n, t] of plan.targets.entries()) {
      const id = seedId('ws_target', plan.key, n);
      const goalOf = targetGoal(w, org, plan.key, t.metric, q.key);
      w.insert('ws_target', {
        id,
        subject_person_id: person,
        metric_name: t.metric,
        unit: 'number',
        direction: 'higher',
        aggregation: 'sum',
        cadence: 'weekly',
        period_label: `Q${q.key.slice(6)} ${q.key.slice(0, 4)}`, // as the app names a quarter: "Q4 2026"
        period_from: isoDate(q.from),
        period_to: isoDate(q.to),
        target_value: 100000,
        set_by_person_id: manager,
        state: 'active',
        ...(goalOf === null ? {} : { objective_id: goalOf }),
        created_at: at(q.from, 10),
        updated_at: at(q.from, 10),
      });
      // fortnightly entries from the second week; together they reach the share of the target that makes it behind or ahead of pace
      const share = t.pace === 'behind' ? Math.max(0, elapsed - 0.35) : Math.min(1.1, elapsed + 0.2);
      const days: DayNumber[] = [];
      for (let d = q.from + 7; d <= A; d += 14) days.push(d);
      for (const [i, day] of days.entries()) {
        w.insert('ws_target_entry', {
          id: seedId('ws_target_entry', id, i),
          target_id: id,
          entry_on: isoDate(day),
          value: Math.round((share * 100) / days.length) * 1000,
          note: '',
          entered_by_person_id: person,
          created_at: at(day, 17),
          updated_at: at(day, 17),
        });
      }
    }
  }

  // the cycles: the current half in calibration, and the one before it, closed with its grades published
  const now = halfOf(A);
  const before = halfOf(A, 1);
  const cycle = (key: string, name: string, from: DayNumber, to: DayNumber, state: 'calibration' | 'closed') => {
    const id = seedId('ws_review_cycle', key);
    w.insert('ws_review_cycle', {
      id,
      name,
      period_from: isoDate(from),
      period_to: isoDate(to),
      self_due_on: isoDate(state === 'closed' ? to + 14 : weekdayBefore(A - 5)),
      manager_due_on: isoDate(state === 'closed' ? to + 28 : weekdayBefore(A - 2)),
      grade_scale_json: SCALE,
      questions_json: QUESTIONS,
      state,
      created_by_person_id: org.id('people.hr.admin.a'),
      created_at: at(Math.min(from + 7, A - 20), 10),
      updated_at: state === 'closed' ? at(Math.min(from + 7, A - 20), 10) : at(A, 9),
    });
    return id;
  };
  // a review's words are sealed in the content tier, into the row the plain tier inserted, the way the app seals them (reads.ts: sealedAt, version 1)
  const sealWords = (id: string, column: 'self_ct' | 'manager_ct' | 'promotion_note_ct', value: unknown, on: DayNumber) =>
    w.fill('ws_review', id, column, sealedRow('ws_review', column, id, 1, typeof value === 'string' ? value : JSON.stringify(value), isoDate(on)), 'content');
  const current = cycle('current', now.name, now.from, now.to, 'calibration');
  for (const [i, key] of calibrationPeople(org).entries()) {
    const created = at(Math.min(now.from + 7, A - 20), 10);
    const id = seedId('ws_review', 'current', key);
    const base = {
      id,
      cycle_id: current,
      subject_person_id: org.id(key),
      manager_person_id: org.id(key === MANAGER_REVIEWED ? 'tech.head' : managerOf(key)),
      created_at: created,
    };
    if (i < PROPOSED.length) {
      // the manager has proposed a grade and a potential; a third of them are already calibrated to a final grade
      const grade = PROPOSED[i] as Grade;
      const options = POTENTIALS[grade];
      const potential = options[hashOf(`${key}|potential`) % options.length] as string;
      const calibrated = i % 3 === 0;
      const promote = recommendsPromotion(key, grade, potential as Potential);
      w.insert('ws_review', {
        ...base,
        self_submitted_at: at(A - 8, 12),
        manager_submitted_at: at(A - 3, 12),
        proposed_grade: grade,
        proposed_potential: potential,
        promotion_recommended: promote ? 1 : 0,
        final_grade: calibrated ? grade : null,
        final_potential: calibrated ? potential : null,
        updated_at: at(A, 9),
      });
      sealWords(id, 'self_ct', selfReview(key, grade), A - 8);
      const assessment = managerAssessment(key, grade, potential as Potential, promote);
      sealWords(id, 'manager_ct', assessment, A - 3);
      if (promote) sealWords(id, 'promotion_note_ct', assessment.promotionNote, A - 3);
    } else {
      // still waiting on their manager: the self review is in, the manager's is not
      w.insert('ws_review', { ...base, self_submitted_at: at(A - 7, 12), manager_submitted_at: null, updated_at: at(A - 7, 12) });
      sealWords(id, 'self_ct', selfReview(key, null), A - 7);
    }
  }
  const old = cycle('previous', before.name, before.from, before.to, 'closed');
  for (const plan of PLANS) {
    if (plan.grade === undefined) continue;
    const when = at(before.to + 20, 12);
    const id = seedId('ws_review', 'previous', plan.key);
    w.insert('ws_review', {
      id,
      cycle_id: old,
      subject_person_id: org.id(plan.key),
      manager_person_id: org.id(managerOf(plan.key)),
      self_submitted_at: at(before.to + 10, 12),
      manager_submitted_at: at(before.to + 16, 12),
      proposed_grade: plan.grade,
      final_grade: plan.grade,
      published_at: when,
      // the cycle is closed: everyone read and acknowledged their result
      acknowledged_at: at(before.to + 23, 10),
      created_at: at(before.from + 7, 10),
      updated_at: when,
    });
    // the closed cycle has no proposed potential, so its assessment holds none
    sealWords(id, 'self_ct', selfReview(plan.key, plan.grade), before.to + 10);
    sealWords(id, 'manager_ct', managerAssessment(plan.key, plan.grade, null, false), before.to + 16);
  }
}
