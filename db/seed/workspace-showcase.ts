// More performance demo data, so the staging screens of the managers' teams show content instead of empty states: for Tech Manager A and
// the reports of his that workspace-performance.ts gives no goals, this quarter's goals with their key results and weekly history, the
// last quarter's closed goals, and targets with their entries. Synthetic, deterministic and idempotent like every row of the seed: ids come
// from seedId, every date is counted back from the as-of day (nothing is dated after it), and every row has a shape the app itself writes.
// Values are in thousandths, so 40000 is 40. Nothing here is sealed: titles, notes and descriptions are plain columns. Role labels only.
import { clockOf, closedOn, endStatus, reachedPercent } from './closed-goals.ts';
import { type Rng, rng, seedId } from './ids.ts';
import { heldByWeek, hashOf, meetingPlans } from './meeting-plan.ts';
import type { Org } from './org.ts';
import type { DeptKey } from './roster.ts';
import { type DayNumber, isoDate, isoWeekday, ist, parseIsoDate } from './time.ts';
import { companyGoalId, parentOf, targetGoal } from './workspace-align.ts';
import { PLANS, type Quarter, quarterOf } from './workspace-performance.ts';
import type { SeedWriter } from './writer.ts';

export type Status = 'on_track' | 'at_risk' | 'off_track';
type Shape = 'steady' | 'fast' | 'late' | 'step' | 'stall' | 'dip';

const TH = 1000;
const STATUS_RANK: Readonly<Record<Status, number>> = { on_track: 1, at_risk: 2, off_track: 3 };
const STATUS_WORD: Readonly<Record<Status, string>> = { on_track: 'on track', at_risk: 'at risk', off_track: 'off track' };

export interface KeyResultPlan {
  readonly title: string;
  readonly metric: 'number' | 'percent' | 'boolean';
  readonly start: number;
  readonly target: number;
  /** Where it stands now (a boolean: 1 when ticked). */
  readonly now: number;
  readonly shape?: Shape;
  /** Its own status now; the goal's status is the worst of its key results'. */
  readonly status?: Status;
  readonly unit?: string;
  /** A rate may wobble; a count never goes backwards (the default). */
  readonly wobbles?: true;
  readonly note?: string;
  /** No update for this many days (the default is six, the last Friday before it): it shows as "not updated" once it is old enough. */
  readonly quiet?: number;
  /** A boolean ticked this many days before the anchor day (the as-of day; for a closed goal, the quarter's last day). */
  readonly doneAgo?: number;
  /** Due this many days from the as-of day (negative: already past). */
  readonly due?: number;
}

export interface GoalPlan {
  readonly person: string;
  readonly title: string;
  readonly weight: number;
  readonly keyResults: readonly KeyResultPlan[];
  readonly description?: string;
}

interface TargetPlan {
  readonly person: string;
  readonly metric: string;
  readonly unit: 'number' | 'percent';
  readonly direction: 'higher' | 'lower';
  readonly aggregation: 'sum' | 'latest';
  readonly cadence: 'weekly' | 'monthly';
  readonly target: number;
  /** A sum: the share of the target the entries add up to on 10 Dec, when 77% of the quarter had gone (ahead: 87% and more, on pace: 67 to 86%,
   * behind: 66% or less), scaled to the as-of day. A level (latest): the latest entry as a share of the target. */
  readonly share: number;
  /** The last entry was this many days before the day before the as-of day. */
  readonly quiet?: number;
  /** Its entries are the 1:1s held with the person's reports, week by week, counted from the seed's own meetings (`share` is not used). */
  readonly heldMeetings?: true;
}

export const kr = (title: string, metric: KeyResultPlan['metric'], start: number, target: number, now: number, shape: Shape = 'steady', more: Partial<KeyResultPlan> = {}): KeyResultPlan => ({
  title,
  metric,
  start,
  target,
  now,
  shape,
  ...more,
});

/** This quarter's goals. Each person's weights add to 100. */
const GOALS: readonly GoalPlan[] = [
  { person: 'tech.engineer.04', title: 'Increase unit test coverage', weight: 40, keyResults: [kr('Line coverage', 'percent', 58, 80, 71), kr('Modules above 70%', 'number', 6, 18, 14, 'late', { unit: 'modules' })] },
  {
    person: 'tech.engineer.04',
    title: 'Upgrade the web framework',
    weight: 40,
    keyResults: [
      kr('Services upgraded', 'number', 0, 9, 3, 'stall', { status: 'at_risk', unit: 'services', note: 'Two services need a library replaced first.' }),
      kr('Upgrade guide published', 'boolean', 0, 1, 0, 'steady', { due: 8 }),
    ],
  },
  { person: 'tech.engineer.04', title: 'Cut cloud spend', weight: 20, keyResults: [kr('Monthly spend', 'number', 100, 80, 87, 'fast', { unit: 'lakh', wobbles: true })] },
  {
    person: 'tech.engineer.05',
    title: 'Ship role-based access controls',
    weight: 65,
    keyResults: [kr('Roles released', 'number', 0, 6, 5, 'step', { unit: 'roles' }), kr('Screens covered', 'percent', 0, 100, 81, 'fast')],
  },
  {
    person: 'tech.engineer.05',
    title: 'Reduce incident response time',
    weight: 35,
    keyResults: [kr('Median time to respond', 'number', 45, 15, 22, 'fast', { unit: 'min', wobbles: true }), kr('Alerts with a runbook', 'percent', 30, 90, 66)],
  },
  {
    person: 'tech.engineer.06',
    title: 'Automate release notes',
    weight: 50,
    keyResults: [kr('Services generating notes', 'number', 0, 10, 7, 'late', { unit: 'services' }), kr('Manual hours per release', 'number', 6, 1, 2, 'fast', { unit: 'hrs', wobbles: true })],
  },
  {
    person: 'tech.engineer.06',
    title: 'Reduce bug backlog',
    weight: 50,
    keyResults: [
      kr('Open bugs older than 30 days', 'number', 140, 50, 108, 'stall', { status: 'at_risk', unit: 'bugs', wobbles: true, note: 'New bugs are arriving as fast as they close.' }),
      kr('Bugs triaged within two days', 'percent', 55, 90, 70),
    ],
  },
  {
    person: 'tech.sysadmin',
    title: 'Rotate service credentials',
    weight: 55,
    keyResults: [kr('Credentials rotated', 'percent', 0, 100, 76), kr('Services with automated rotation', 'number', 2, 12, 9, 'late', { unit: 'services' })],
  },
  {
    person: 'tech.sysadmin',
    title: 'Complete quarterly access reviews',
    weight: 45,
    keyResults: [kr('Systems reviewed', 'number', 0, 14, 12, 'steady', { unit: 'systems' }), kr('Stale accounts removed', 'number', 0, 40, 33, 'fast', { unit: 'accounts' })],
  },
  {
    person: 'tech.manager.a',
    title: 'Hire two senior engineers',
    weight: 60,
    description: 'Two senior hires in seat before the new year freeze.',
    keyResults: [kr('Offers accepted', 'number', 0, 2, 1, 'step', { status: 'at_risk', unit: 'offers', note: 'The second candidate is still deciding.' }), kr('Interviews completed', 'number', 0, 24, 17, 'steady', { unit: 'interviews' })],
  },
  {
    person: 'tech.manager.a',
    title: 'Cut code review wait time',
    weight: 40,
    keyResults: [kr('Median review wait', 'number', 30, 12, 17, 'fast', { unit: 'hrs', wobbles: true }), kr('Pull requests open over five days', 'number', 18, 3, 7, 'late', { unit: 'PRs', wobbles: true })],
  },
];

/** This quarter's goals of the people who run the demo's other screens: the admin's own. */
const OTHER_GOALS: readonly GoalPlan[] = [
  {
    person: 'people.hr.admin.a',
    title: 'Get every self review in',
    weight: 60,
    keyResults: [kr('Self reviews submitted', 'percent', 0, 100, 94, 'fast'), kr('Nudge sent to late reviewers', 'boolean', 0, 1, 1, 'steady', { doneAgo: 12 })],
  },
  {
    person: 'people.hr.admin.a',
    title: 'Clear the open record corrections',
    weight: 40,
    keyResults: [kr('Open corrections', 'number', 25, 0, 5, 'fast', { unit: 'corrections', wobbles: true }), kr('Days to close a correction', 'number', 6, 2, 3, 'fast', { unit: 'days', wobbles: true })],
  },
];

/** The company's goals of this quarter: the leadership member owns them. Each is under no other goal; departments align to them. */
const COMPANY_GOALS: readonly GoalPlan[] = [
  {
    person: 'leadership.member.a',
    title: 'Grow recurring revenue',
    weight: 0,
    description: 'Grow what customers pay us every month, and keep the customers we have.',
    keyResults: [kr('Recurring revenue', 'number', 120, 150, 139, 'steady', { unit: 'lakh' }), kr('Net revenue retention', 'percent', 92, 100, 97, 'late', { wobbles: true })],
  },
  {
    person: 'leadership.member.a',
    title: 'Ship the platform roadmap',
    weight: 0,
    description: 'Deliver the milestones we promised customers this quarter.',
    keyResults: [
      kr('Milestones shipped', 'number', 0, 12, 8, 'step', { status: 'at_risk', unit: 'milestones', note: 'Two milestones wait on the access-control work.' }),
      kr('Customer-reported defects', 'number', 40, 15, 24, 'fast', { unit: 'defects', wobbles: true }),
    ],
  },
  {
    person: 'leadership.member.a',
    title: 'Build a stable, skilled team',
    weight: 0,
    description: 'Fill the senior roles and keep the people who do the work well.',
    keyResults: [kr('Senior roles filled', 'number', 0, 6, 4, 'step', { unit: 'roles' }), kr('Regretted attrition', 'percent', 8, 4, 5.5, 'fast', { wobbles: true })],
  },
  {
    person: 'leadership.member.a',
    title: 'Deepen customer trust',
    weight: 0,
    description: 'Answer faster and fix what customers tell us is broken.',
    keyResults: [
      kr('Customer satisfaction', 'percent', 78, 90, 82, 'stall', { status: 'off_track', note: 'Support delays in November pulled it down.', wobbles: true }),
      kr('First response time', 'number', 8, 2, 4, 'fast', { unit: 'hrs', wobbles: true }),
    ],
  },
];

/** Each department's goals of this quarter, owned by its head, under one of the company's goals (`parent` is its index in COMPANY_GOALS). */
const DEPARTMENT_GOALS: readonly { dept: DeptKey; parent: number; plan: GoalPlan }[] = [
  { dept: 'tech', parent: 1, plan: { person: 'tech.head', title: 'Raise delivery reliability', weight: 0, keyResults: [kr('Deploys without a rollback', 'percent', 90, 99, 96, 'steady'), kr('Time to restore service', 'number', 90, 30, 45, 'fast', { unit: 'min', wobbles: true })] } },
  { dept: 'tech', parent: 2, plan: { person: 'tech.head', title: 'Hire and keep senior engineers', weight: 0, keyResults: [kr('Senior engineers hired', 'number', 0, 3, 2, 'step', { unit: 'engineers' }), kr('Days for a new engineer to ship', 'number', 20, 10, 13, 'fast', { unit: 'days', wobbles: true })] } },
  { dept: 'product', parent: 0, plan: { person: 'product.head', title: 'Launch self-serve onboarding', weight: 0, keyResults: [kr('Accounts onboarded without help', 'percent', 20, 60, 44, 'late'), kr('Onboarding guide published', 'boolean', 0, 1, 1, 'steady', { doneAgo: 20 })] } },
  { dept: 'product', parent: 3, plan: { person: 'product.head', title: 'Raise product satisfaction', weight: 0, keyResults: [kr('Product satisfaction', 'percent', 75, 88, 80, 'steady', { wobbles: true }), kr('Feature requests answered', 'percent', 40, 90, 63, 'steady')] } },
  { dept: 'marketing', parent: 0, plan: { person: 'marketing.head', title: 'Grow the qualified pipeline', weight: 0, keyResults: [kr('Qualified leads', 'number', 0, 1200, 930, 'steady', { unit: 'leads' }), kr('Cost per qualified lead', 'number', 900, 700, 780, 'fast', { unit: 'rupees', wobbles: true })] } },
  { dept: 'marketing', parent: 3, plan: { person: 'marketing.head', title: 'Grow reach through content', weight: 0, keyResults: [kr('Newsletter subscribers', 'number', 4000, 6000, 5100, 'steady', { unit: 'readers' }), kr('Customer stories published', 'number', 0, 8, 5, 'step', { unit: 'stories' })] } },
  { dept: 'people', parent: 2, plan: { person: 'people.hr.sponsor', title: 'Run the half-year review on time', weight: 0, keyResults: [kr('Reviews completed', 'percent', 0, 100, 85, 'late'), kr('Managers trained', 'number', 0, 12, 12, 'fast', { unit: 'managers' })] } },
  { dept: 'people', parent: 2, plan: { person: 'people.hr.sponsor', title: 'Make people records trustworthy', weight: 0, keyResults: [kr('Records verified', 'percent', 70, 100, 93, 'fast'), kr('Open corrections', 'number', 25, 0, 4, 'fast', { unit: 'corrections', wobbles: true })] } },
  { dept: 'leadership', parent: 1, plan: { person: 'leadership.member.a', title: 'Review each department every month', weight: 0, keyResults: [kr('Department reviews held', 'number', 0, 12, 9, 'steady', { unit: 'reviews' })] } },
];

/** The company's goals of the last quarter, closed. */
const LAST_COMPANY_GOALS: readonly GoalPlan[] = [
  { person: 'leadership.member.a', title: 'Close the year-end renewals', weight: 0, keyResults: [kr('Renewals closed', 'percent', 0, 100, 64, 'late'), kr('Net revenue retention', 'percent', 90, 100, 96, 'steady', { wobbles: true })] },
  { person: 'leadership.member.a', title: 'Launch the partner programme', weight: 0, keyResults: [kr('Partners onboarded', 'number', 0, 10, 7, 'step', { unit: 'partners' }), kr('Partner leads passed', 'number', 0, 120, 84, 'steady', { unit: 'leads' })] },
];

/** Each department's goal of the last quarter, closed. */
const LAST_DEPARTMENT_GOALS: readonly { dept: DeptKey; plan: GoalPlan }[] = [
  { dept: 'tech', plan: { person: 'tech.head', title: 'Move the platform to the new cluster', weight: 0, keyResults: [kr('Services moved', 'number', 0, 12, 9, 'step', { unit: 'services' }), kr('Unplanned downtime', 'number', 60, 20, 31, 'fast', { unit: 'min', wobbles: true })] } },
  { dept: 'product', plan: { person: 'product.head', title: 'Ship the first version of reports', weight: 0, keyResults: [kr('Report types shipped', 'number', 0, 6, 4, 'step', { unit: 'reports' }), kr('Customers using reports', 'percent', 0, 40, 27, 'late')] } },
  { dept: 'marketing', plan: { person: 'marketing.head', title: 'Grow the newsletter', weight: 0, keyResults: [kr('Subscribers', 'number', 3000, 4000, 3720, 'steady', { unit: 'readers' }), kr('Open rate', 'percent', 28, 40, 35, 'steady', { wobbles: true })] } },
  { dept: 'people', plan: { person: 'people.hr.sponsor', title: 'Set up the people system', weight: 0, keyResults: [kr('People records loaded', 'percent', 0, 100, 96, 'fast'), kr('Managers trained', 'number', 0, 12, 10, 'steady', { unit: 'managers' })] } },
  { dept: 'leadership', plan: { person: 'leadership.member.a', title: 'Hold the quarterly planning', weight: 0, keyResults: [kr('Department plans agreed', 'number', 0, 4, 3, 'step', { unit: 'plans' })] } },
];

/**
 * Everyone else of the working departments has a goal and half of them a target, so a head's team page and Insights read as a company's would, not
 * with a dash for most of its people. Each is one goal with one key result, near the pace of the quarter; the words depend on the department.
 */
const GENERIC: Readonly<Partial<Record<DeptKey, readonly (readonly [string, string])[]>>> = {
  tech: [
    ['Reduce production incidents', 'Incidents followed up and closed'],
    ['Improve the test coverage of the owned services', 'Services above the coverage line'],
    ['Shorten the release cycle', 'Releases on the new pipeline'],
    ['Write the runbooks for the owned services', 'Runbooks written and reviewed'],
    ['Cut cloud spend on the owned services', 'Spend reduction reached'],
  ],
  product: [
    ['Improve the first-week experience', 'Customer interviews turned into changes'],
    ['Define the success measures for the next release', 'Measures agreed and tracked'],
    ['Tidy the product backlog', 'Items refined and ranked'],
  ],
  marketing: [
    ['Lift conversion on the main campaign', 'Share of the conversion goal reached'],
    ['Publish the content plan for the quarter', 'Pieces published'],
    ['Run the creative tests for the quarter', 'Tests completed'],
    ['Keep the weekly scorecard current', 'Weeks entered on time'],
  ],
  people: [
    ['Answer employee questions within a day', 'Questions answered within a day'],
    ['Keep the people records correct', 'Records verified'],
  ],
};
const GENERIC_TARGETS: Readonly<Partial<Record<DeptKey, string>>> = { tech: 'Pull requests reviewed', product: 'Customer calls held', marketing: 'Creative assets shipped', people: 'Employee questions closed' };

/** Tech Manager A's goals of the last quarter, closed. */
const LAST_GOALS: readonly GoalPlan[] = [
  {
    person: 'tech.manager.a',
    title: 'Build the quarterly roadmap with product',
    weight: 60,
    keyResults: [kr('Roadmap items agreed', 'number', 0, 15, 11, 'fast', { unit: 'items' }), kr('Items delivered on the date', 'percent', 0, 80, 56)],
  },
  { person: 'tech.manager.a', title: 'Hold monthly career talks', weight: 40, keyResults: [kr('Career talks held', 'number', 0, 21, 18, 'steady', { unit: 'talks' })] },
  // every other report of Tech Manager A has a closed quarter too, so "vs last quarter" reads on each person's page as it does on the team's
  { person: 'tech.engineer.02', title: 'Stabilise the billing tests', weight: 100, keyResults: [kr('Flaky billing tests', 'number', 18, 0, 10, 'fast', { unit: 'tests', wobbles: true }), kr('Tests moved to the new runner', 'percent', 0, 100, 52)] },
  { person: 'tech.engineer.03', title: 'Finish the audit log design', weight: 60, keyResults: [kr('Design sections agreed', 'number', 0, 8, 5, 'steady', { unit: 'sections' }), kr('Reviewers signed off', 'boolean', 0, 1, 0, 'steady')] },
  { person: 'tech.engineer.03', title: 'Pair on the migrations', weight: 40, keyResults: [kr('Pairing sessions', 'number', 0, 10, 9, 'steady', { unit: 'sessions' })] },
  { person: 'tech.engineer.04', title: 'Cut the build time', weight: 50, keyResults: [kr('Median build time', 'number', 22, 12, 17, 'fast', { unit: 'min', wobbles: true }), kr('Services with caching', 'number', 0, 10, 5, 'late', { unit: 'services' })] },
  { person: 'tech.engineer.04', title: 'Update the contributor guide', weight: 50, keyResults: [kr('Guide pages reviewed', 'number', 0, 12, 7, 'steady', { unit: 'pages' })] },
  { person: 'tech.engineer.05', title: 'Ship single sign-on', weight: 100, keyResults: [kr('Apps connected', 'number', 0, 5, 4, 'step', { unit: 'apps' }), kr('Failed sign-ins', 'percent', 6, 1, 3, 'fast', { wobbles: true })] },
  { person: 'tech.engineer.06', title: 'Retire the old deploy script', weight: 60, keyResults: [kr('Services moved', 'number', 0, 9, 5, 'late', { unit: 'services' }), kr('Rollback drills held', 'number', 0, 3, 2, 'steady', { unit: 'drills' })] },
  { person: 'tech.engineer.06', title: 'Improve incident notes', weight: 40, keyResults: [kr('Incidents with notes', 'percent', 40, 95, 70, 'fast')] },
  { person: 'tech.sysadmin', title: 'Patch every server', weight: 100, keyResults: [kr('Servers patched', 'percent', 60, 100, 98, 'fast'), kr('Critical findings open', 'number', 12, 0, 1, 'fast', { unit: 'findings', wobbles: true })] },
  { person: 'people.hr.admin.a', title: 'Prepare the review cycle', weight: 100, keyResults: [kr('Set-up steps done', 'number', 0, 10, 8, 'steady', { unit: 'steps' }), kr('People records checked', 'percent', 50, 100, 91, 'fast')] },
];

/** The company's goals of the quarter before the last, closed. */
const EARLIER_COMPANY_GOALS: readonly GoalPlan[] = [
  { person: 'leadership.member.a', title: 'Open the second sales region', weight: 0, keyResults: [kr('Regional revenue', 'number', 0, 60, 38, 'late', { unit: 'lakh' }), kr('Customers signed', 'number', 0, 15, 12, 'step', { unit: 'customers' })] },
  { person: 'leadership.member.a', title: 'Move to the new office', weight: 0, keyResults: [kr('Teams moved', 'number', 0, 5, 5, 'steady', { unit: 'teams' }), kr('Desks ready', 'percent', 0, 100, 92, 'fast')] },
];

/** Each department's goal of the quarter before the last, closed. */
const EARLIER_DEPARTMENT_GOALS: readonly { dept: DeptKey; plan: GoalPlan }[] = [
  { dept: 'tech', plan: { person: 'tech.head', title: 'Set up the staging environment', weight: 0, keyResults: [kr('Services on staging', 'number', 0, 12, 8, 'steady', { unit: 'services' }), kr('Deploys to staging a week', 'number', 0, 20, 12, 'late', { unit: 'deploys' })] } },
  { dept: 'product', plan: { person: 'product.head', title: 'Run the customer research round', weight: 0, keyResults: [kr('Interviews held', 'number', 0, 20, 19, 'steady', { unit: 'interviews' }), kr('Findings shared', 'boolean', 0, 1, 1, 'steady', { doneAgo: 15 })] } },
  { dept: 'marketing', plan: { person: 'marketing.head', title: 'Rebuild the website', weight: 0, keyResults: [kr('Pages moved', 'percent', 0, 100, 58, 'late')] } },
  { dept: 'people', plan: { person: 'people.hr.sponsor', title: 'Roll out the new handbook', weight: 0, keyResults: [kr('Sections published', 'number', 0, 14, 13, 'fast', { unit: 'sections' })] } },
  { dept: 'leadership', plan: { person: 'leadership.member.a', title: 'Agree the annual plan', weight: 0, keyResults: [kr('Plan sections signed off', 'number', 0, 6, 4, 'steady', { unit: 'sections' })] } },
];

/** Tech Manager A's and his reports' goals of the quarter before the last, closed: where some ended higher than the quarter after, and some lower. */
const EARLIER_GOALS: readonly GoalPlan[] = [
  { person: 'tech.manager.a', title: 'Set up the on-call rota', weight: 60, keyResults: [kr('Weeks covered by a named person', 'number', 0, 13, 12, 'steady', { unit: 'weeks' }), kr('Handover notes written', 'percent', 0, 100, 78, 'fast')] },
  { person: 'tech.manager.a', title: 'Run the quarterly planning', weight: 40, keyResults: [kr('Planning sessions held', 'number', 0, 4, 3, 'step', { unit: 'sessions' })] },
  { person: 'tech.engineer.02', title: 'Cut the billing test run time', weight: 100, keyResults: [kr('Median run time', 'number', 40, 15, 29, 'fast', { unit: 'min', wobbles: true }), kr('Tests run in parallel', 'percent', 0, 100, 35)] },
  { person: 'tech.engineer.03', title: 'Draft the audit log requirements', weight: 60, keyResults: [kr('Requirements agreed', 'number', 0, 12, 9, 'steady', { unit: 'items' })] },
  { person: 'tech.engineer.03', title: 'Review the data retention rules', weight: 40, keyResults: [kr('Rules reviewed', 'number', 0, 8, 3, 'late', { unit: 'rules' })] },
  { person: 'tech.engineer.04', title: 'Add tests to the oldest modules', weight: 50, keyResults: [kr('Modules with tests', 'number', 0, 10, 4, 'late', { unit: 'modules' })] },
  { person: 'tech.engineer.04', title: 'Reduce build failures', weight: 50, keyResults: [kr('Failed builds', 'percent', 22, 5, 12, 'fast', { wobbles: true })] },
  { person: 'tech.engineer.05', title: 'Move logins to the new provider', weight: 100, keyResults: [kr('Apps moved', 'number', 0, 5, 3, 'step', { unit: 'apps' }), kr('Staff signed in on the new provider', 'percent', 0, 100, 72, 'fast')] },
  { person: 'tech.engineer.06', title: 'Write the release checklist', weight: 60, keyResults: [kr('Checklist items agreed', 'number', 0, 20, 18, 'fast', { unit: 'items' })] },
  { person: 'tech.engineer.06', title: 'Run the rollback drills', weight: 40, keyResults: [kr('Drills held', 'number', 0, 4, 1, 'late', { unit: 'drills' })] },
  { person: 'tech.sysadmin', title: 'Retire the old file server', weight: 100, keyResults: [kr('Teams moved', 'number', 0, 6, 6, 'steady', { unit: 'teams' }), kr('Data verified', 'percent', 0, 100, 94, 'fast')] },
  { person: 'people.hr.admin.a', title: 'Tidy the onboarding checklist', weight: 100, keyResults: [kr('Steps rewritten', 'number', 0, 12, 7, 'steady', { unit: 'steps' }), kr('New joiners using it', 'percent', 0, 100, 60)] },
];

const TARGETS: readonly TargetPlan[] = [
  { person: 'tech.manager.a', metric: '1:1s held with reports', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 48, share: 0.8, heldMeetings: true },
  { person: 'tech.engineer.03', metric: 'Story points delivered', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 300, share: 0.57 },
  { person: 'tech.engineer.03', metric: 'Open production defects', unit: 'number', direction: 'lower', aggregation: 'latest', cadence: 'weekly', target: 10, share: 0.9 },
  { person: 'tech.engineer.04', metric: 'Code coverage', unit: 'percent', direction: 'higher', aggregation: 'latest', cadence: 'monthly', target: 80, share: 0.95 },
  { person: 'tech.engineer.04', metric: 'Pull requests reviewed', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 60, share: 0.82 },
  { person: 'tech.engineer.05', metric: 'Story points delivered', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 300, share: 0.85 },
  { person: 'tech.engineer.06', metric: 'Bugs closed', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 80, share: 0.55, quiet: 7 },
  { person: 'tech.sysadmin', metric: 'Access requests closed', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 150, share: 0.92 },
  { person: 'tech.sysadmin', metric: 'Patch compliance', unit: 'percent', direction: 'higher', aggregation: 'latest', cadence: 'monthly', target: 95, share: 0.98 },
  { person: 'people.hr.admin.a', metric: 'Record corrections closed', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 40, share: 0.8 },
  { person: 'people.hr.admin.a', metric: 'Onboarding done in five days', unit: 'percent', direction: 'higher', aggregation: 'latest', cadence: 'monthly', target: 95, share: 0.96 },
  { person: 'tech.head', metric: 'Releases shipped to customers', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 120, share: 0.85 },
  { person: 'product.head', metric: 'Customer calls joined', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 60, share: 0.62 },
  { person: 'marketing.head', metric: 'Campaigns launched', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 40, share: 0.78 },
  { person: 'people.hr.sponsor', metric: 'Policy reviews completed', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 30, share: 0.9 },
  { person: 'leadership.member.a', metric: 'Department check-ins held', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 24, share: 0.75 },
];
/** The last quarter's target, closed with its entries: [person, metric, target, the share reached]. */
const LAST_TARGETS: readonly [string, string, number, number][] = [
  ['tech.manager.a', '1:1s held with reports', 44, 0],
  ['people.hr.admin.a', 'Record corrections closed', 36, 33 / 36],
  ['tech.engineer.07', 'Reviews completed', 90, 0.82],
  ['product.member.01', 'Customer calls held', 12, 0.92],
  ['tech.engineer.01', 'Tickets closed', 50, 0.88],
  ['tech.engineer.02', 'Pull requests reviewed', 60, 0.52],
  ['tech.engineer.03', 'Story points delivered', 280, 0.84],
  ['tech.engineer.04', 'Pull requests reviewed', 55, 0.86],
  ['tech.engineer.05', 'Story points delivered', 280, 0.94],
  ['tech.engineer.06', 'Bugs closed', 75, 0.64],
  ['tech.sysadmin', 'Access requests closed', 140, 0.94],
  ['tech.head', 'Releases shipped to customers', 110, 0.86],
  ['product.head', 'Customer calls joined', 55, 0.7],
  ['marketing.head', 'Campaigns launched', 36, 0.8],
  ['people.hr.sponsor', 'Policy reviews completed', 28, 0.93],
  ['leadership.member.a', 'Department check-ins held', 22, 0.82],
];

/** The quarter's share gone on 10 Dec 2026 (71 of 92 days): the day the `share` figures were set for. */
export const REFERENCE_ELAPSED = 71 / 92;

/** The weekday on or before `day`: a closing reading is never on a Saturday or a Sunday. */
const weekdayOnOrBefore = (day: DayNumber): DayNumber => (isoWeekday(day) > 5 ? day - (isoWeekday(day) - 5) : day);

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const roundTo = (n: number, digits: number): number => Math.round(n * 10 ** digits) / 10 ** digits;

/** The share (0 to 1) of the way from the first reading to the latest one at time t in (0, 1]. */
function shapeFraction(shape: Shape, t: number, r: Rng): number {
  let s: number;
  switch (shape) {
    case 'steady':
      s = t;
      break;
    case 'fast':
      s = 1 - (1 - t) ** 2.2;
      break;
    case 'late':
      s = t ** 2.4;
      break;
    case 'step':
      s = Math.max(0, (t < 1 ? Math.min(1, (Math.trunc(t * 4.999) + 1) / 5) : 1) - 0.1);
      break;
    case 'stall': // climbs, plateaus for weeks, creeps up again
      s = t <= 0.4 ? 0.6 * Math.min(1, t / 0.4) : t <= 0.75 ? 0.6 + (0.08 * (t - 0.4)) / 0.35 : 0.68 + (0.32 * (t - 0.75)) / 0.25;
      break;
    case 'dip': // climbs, falls back around the middle, recovers
      s = t + (t >= 0.45 && t <= 0.65 ? -0.13 : 0);
      break;
  }
  return clamp(s + (r.next() * 0.05 - 0.025), 0, 1);
}

interface Reading {
  readonly day: DayNumber;
  readonly value: number;
  readonly status: Status;
}

/** The weekly readings of one key result, ending on the current value. */
function readings(plan: KeyResultPlan, key: string, from: DayNumber, anchor: DayNumber, A: DayNumber, born: DayNumber, closed: boolean): Reading[] {
  const r = rng(key);
  const boolean = plan.metric === 'boolean';
  const start = boolean ? 0 : plan.start;
  const target = boolean ? 1 : plan.target;
  const digits = plan.metric === 'percent' ? 1 : 0;
  const lo = Math.min(start, target);
  const hi = Math.max(start, target);
  // Fridays from the quarter's first one to the last that leaves it quiet for its days; the closing reading is the day before the anchor
  const lastFriday = anchor - (plan.quiet ?? (closed ? 5 : 6));
  const fridays: DayNumber[] = [];
  for (let d = from; d <= lastFriday; d++) if (isoWeekday(d) === 5) fridays.push(d);
  const first = fridays[0];
  const finalOn = plan.quiet === undefined ? weekdayOnOrBefore(anchor - 1) : null;
  let seq: { day: DayNumber; value: number }[] = [];
  if (boolean) {
    const flip = plan.doneAgo === undefined ? null : anchor - plan.doneAgo;
    if (first !== undefined) seq.push({ day: first, value: 0 });
    if (flip !== null) seq.push({ day: flip, value: 1 });
    else for (let i = 4; i < fridays.length; i += 4) seq.push({ day: fridays[i] as DayNumber, value: 0 });
    seq.push({ day: finalOn ?? fridays[fridays.length - 1] ?? anchor - 1, value: flip !== null ? 1 : 0 });
  } else {
    let prev = start;
    const n = fridays.length;
    for (const [j, d] of fridays.entries()) {
      if (r.chance(0.12) && j > 0 && j < n - 1) continue;
      const t = (j + 1) / (n + 1);
      let v = start + (plan.now - start) * shapeFraction(plan.shape ?? 'steady', t, r);
      if (plan.wobbles === undefined) v = plan.now >= start ? Math.max(v, prev) : Math.min(v, prev); // counts never go backwards
      v = roundTo(clamp(v, lo, hi), digits);
      prev = v;
      seq.push({ day: d, value: v });
    }
    // the last reading is the current value: on the closing day, or (a quiet one) on its last Friday
    if (finalOn !== null) seq.push({ day: finalOn, value: roundTo(plan.now, digits) });
    else if (seq.length > 0) seq[seq.length - 1] = { day: (seq[seq.length - 1] as { day: DayNumber }).day, value: roundTo(plan.now, digits) };
  }
  // nothing before the goal was made or after the day before the as-of day; one reading on the same day keeps the later
  const latest = Math.min(anchor - 1, A - 1);
  const byDay = new Map<DayNumber, number>();
  for (const s of seq.sort((a, b) => a.day - b.day)) if (s.day > born && s.day <= latest) byDay.set(s.day, s.value);
  if (byDay.size === 0) byDay.set(Math.max(born + 1, Math.min(latest, A - 1)), boolean ? (plan.doneAgo === undefined ? 0 : 1) : roundTo(plan.now, digits));
  seq = [...byDay.entries()].map(([day, value]) => ({ day, value })).sort((a, b) => a.day - b.day);
  // a closed goal ended where it ended: achieved, partly met or missed by how much of its target it reached, unless the plan says
  const finalStatus = plan.status ?? (closed ? endStatus(reachedPercent(plan.metric, start, target, plan.now)) : 'on_track');
  const total = seq.length;
  return seq.map((s, j) => {
    let status: Status;
    if (j === total - 1) status = finalStatus;
    else if (finalStatus === 'on_track') status = 'on_track';
    else if (finalStatus === 'at_risk') status = j >= Math.max(1, Math.trunc(total * 0.55)) ? 'at_risk' : 'on_track';
    else status = j >= Math.trunc(total * 0.75) ? 'off_track' : j >= Math.trunc(total * 0.4) ? 'at_risk' : 'on_track';
    return { ...s, status };
  });
}

/** 05:00 to 11:59 UTC on `day` (10:30 to 17:29 IST), the minute and second varying with the update. */
function instant(day: DayNumber, j: number, ordinal: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${isoDate(day)}T${pad(5 + ((j * 3 + ordinal * 2) % 7))}:${pad((j * 13 + ordinal * 17) % 60)}:${pad((j * 7) % 60)}.000Z`;
}

/** What sets a goal apart from a person's own: the company's and a department's have no approval and no weight, and may sit under another. */
export interface GoalOptions {
  readonly level?: 'company' | 'department';
  readonly dept?: DeptKey;
  /** The goal this one is aligned to (it is written first). */
  readonly parent?: string | null;
  /** The quarter before the last one: its ids are its own. */
  readonly era?: 'earlier';
}

/** The company's goals and the departments' for this quarter, written before any goal of a person so that theirs can be aligned to them. */
export function writeCompanyGoals(w: SeedWriter, org: Org): void {
  const { goal, q } = goalWriter(w, org);
  for (const [n, plan] of COMPANY_GOALS.entries()) goal(plan, n, q, false, { level: 'company' });
  const counter = new Map<DeptKey, number>();
  for (const d of DEPARTMENT_GOALS) {
    const n = counter.get(d.dept) ?? 0;
    counter.set(d.dept, n + 1);
    goal(d.plan, n, q, false, { level: 'department', dept: d.dept, parent: companyGoalId(d.parent) });
  }
  // and last quarter's, closed: so the leadership member's and each head's Home reads "vs last quarter" as everyone's does
  const last = quarterOf(org.asOf, 1);
  for (const [n, plan] of LAST_COMPANY_GOALS.entries()) goal(plan, n, last, true, { level: 'company' });
  const lastCounter = new Map<DeptKey, number>();
  for (const d of LAST_DEPARTMENT_GOALS) {
    const n = lastCounter.get(d.dept) ?? 0;
    lastCounter.set(d.dept, n + 1);
    goal(d.plan, n, last, true, { level: 'department', dept: d.dept });
  }
  // and the quarter before that's, so "vs last quarter" reads on the quarter that is now last
  const earlier = quarterOf(org.asOf, 2);
  for (const [n, plan] of EARLIER_COMPANY_GOALS.entries()) goal(plan, n, earlier, true, { level: 'company', era: 'earlier' });
  for (const d of EARLIER_DEPARTMENT_GOALS) goal(d.plan, 0, earlier, true, { level: 'department', dept: d.dept, era: 'earlier' });
}

export function goalWriter(w: SeedWriter, org: Org) {
  const A = org.asOf;
  const q = quarterOf(A);
  const at = (day: DayNumber, hh: number, mm = 0) => ist(day, hh, mm);
  const managerOf = (key: string): string => org.managerOn(key, A) ?? 'tech.head';
  const weights = new Map<string, number>();

  const goal = (plan: GoalPlan, n: number, quarter: Quarter, closed: boolean, options: GoalOptions = {}): void => {
    const level = options.level ?? 'individual';
    const person = org.id(plan.person);
    const manager = org.id(managerOf(plan.person));
    const when = options.era ?? (closed ? 'last' : 'now');
    const key = level === 'company' ? `${when}.company.${n}` : level === 'department' ? `${when}.dept.${options.dept}.${n}` : `${when}.${plan.person}.${n}`;
    const objective = seedId('ws_objective', 'showcase', key);
    const anchor = closed ? quarter.to : A;
    // made two days before the quarter, and a month before today at the latest, so a quarter that has just begun still has history; a closed goal was made
    // over the days before its quarter and closed over the days after it, each at its own time of day
    const born = closed ? quarter.from - 3 - (hashOf(`born|${key}`) % 5) : Math.min(quarter.from - 2, A - 30);
    const madeAt = clockOf(`made|${key}`);
    const made = closed ? { hh: 9 + ((madeAt.hh - 9) % 5), mm: madeAt.mm } : { hh: 13, mm: 30 };
    const submitted = at(born, 16, 20);
    const decided = at(born + 1, 11, 10);
    const rows = plan.keyResults.map((k, i) => {
      const id = seedId('ws_key_result', 'showcase', key, i);
      return { plan: k, id, ordinal: i, created: at(born, made.hh, made.mm + 7 * (i + 1) > 59 ? 59 : made.mm + 7 * (i + 1)), readings: readings(k, `showcase|${key}|${i}`, quarter.from, anchor, A, born, closed) };
    });
    const status = rows.reduce<Status>((worst, row) => {
      const s = row.readings[row.readings.length - 1]?.status ?? row.plan.status ?? 'on_track';
      return STATUS_RANK[s] > STATUS_RANK[worst] ? s : worst;
    }, 'on_track');
    const created = at(born, made.hh, made.mm);
    // an objective was last touched by its newest update
    const newest = rows.flatMap((row) => row.readings.map((r, j) => instant(r.day, j, row.ordinal))).sort().pop() ?? created;
    const closing = closed ? clockOf(`closing|${key}`) : { hh: 10, mm: 0 };
    const updated = closed ? at(closedOn(key, quarter.to, A), closing.hh, closing.mm) : newest;
    const individual = level === 'individual';
    if (individual) weights.set(`${plan.person}|${quarter.key}`, (weights.get(`${plan.person}|${quarter.key}`) ?? 0) + plan.weight);
    w.insert('ws_objective', {
      id: objective,
      level,
      ...(level === 'department' && options.dept !== undefined ? { org_unit_id: org.deptId[options.dept] } : {}),
      owner_person_id: person,
      ...(options.parent === undefined || options.parent === null ? {} : { parent_objective_id: options.parent }),
      title: plan.title,
      description: plan.description ?? '',
      period_key: quarter.key,
      period_from: isoDate(quarter.from),
      period_to: isoDate(quarter.to),
      state: closed ? 'closed' : 'active',
      status,
      weight: individual ? plan.weight : 0,
      approval_state: individual ? 'approved' : 'not_required',
      ...(individual ? { submitted_at: submitted, decided_by_person_id: manager, decided_at: decided } : {}),
      created_by_person_id: person,
      created_at: created,
      updated_at: updated,
    });
    const log: { at: string; actor: string; action: string; summary: string }[] = individual
      ? [
          { at: created, actor: person, action: 'created', summary: 'Created this goal as a draft' },
          { at: submitted, actor: person, action: 'submitted', summary: 'Submitted it for approval' },
          { at: decided, actor: manager, action: 'approved', summary: 'Approved it' },
        ]
      : [{ at: created, actor: person, action: 'created', summary: 'Created this goal' }];
    if (closed) log.push({ at: updated, actor: person, action: 'closed', summary: 'Closed it' });
    for (const row of rows) {
      const k = row.plan;
      const boolean = k.metric === 'boolean';
      const start = boolean ? 0 : k.start;
      const target = boolean ? 1 : k.target;
      const lastReading = row.readings[row.readings.length - 1];
      const current = Math.round((lastReading?.value ?? start) * TH);
      const lastAt = lastReading ? instant(lastReading.day, row.readings.length - 1, row.ordinal) : row.created;
      w.insert('ws_key_result', {
        id: row.id,
        objective_id: objective,
        title: k.title,
        metric: k.metric,
        unit: boolean ? null : (k.unit ?? null),
        start_value: start * TH,
        target_value: target * TH,
        current_value: current,
        weight: TH,
        owner_person_id: person,
        due_on: k.due === undefined ? null : isoDate(A + k.due),
        ordinal: row.ordinal,
        state: 'active',
        created_at: row.created,
        updated_at: lastAt,
      });
      log.push({ at: row.created, actor: person, action: 'key_result_added', summary: `Added the key result "${k.title}"` });
      for (const [j, reading] of row.readings.entries()) {
        const when = instant(reading.day, j, row.ordinal);
        const value = Math.round(reading.value * TH);
        w.insert('ws_kr_update', {
          id: seedId('ws_kr_update', row.id, j),
          key_result_id: row.id,
          value,
          status: reading.status,
          note: j === row.readings.length - 1 ? (k.note ?? '') : '',
          author_person_id: person,
          created_at: when,
        });
        const percent = boolean ? (value >= TH ? 100 : 0) : Math.round(clamp(((value - start * TH) / ((target - start) * TH)) * 100, 0, 100));
        log.push({ at: when, actor: person, action: 'progress_updated', summary: `Updated "${k.title}" to ${percent}% and marked it ${STATUS_WORD[reading.status]}` });
      }
    }
    for (const [j, entry] of log.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).entries()) {
      w.insert('ws_activity', { id: seedId('ws_activity', objective, j), entity_kind: 'objective', entity_id: objective, actor_person_id: entry.actor, action: entry.action, summary: entry.summary, created_at: entry.at });
    }
  };

  return { goal, weights, q, A, at, managerOf };
}

/** Goals not yet agreed: a person's own drafts, goals sent to their manager and waiting, and one sent back. They carry no weight until approved. */
export interface DraftPlan {
  readonly person: string;
  readonly title: string;
  readonly keyResult: string;
  readonly target: number;
  readonly unit: string;
  readonly approval: 'draft' | 'submitted' | 'returned';
  /** Sent this many days before the as-of day. */
  readonly ago?: number;
  readonly note?: string;
}
const DRAFTS: readonly DraftPlan[] = [
  { person: 'tech.manager.a', title: 'Introduce engineering levels', keyResult: 'Engineers placed on a level', target: 8, unit: 'engineers', approval: 'draft' },
  { person: 'tech.manager.a', title: 'Run a hiring retrospective', keyResult: 'Process changes adopted', target: 4, unit: 'changes', approval: 'returned', ago: 6, note: 'Say how you will measure the changes, then send it again.' },
  { person: 'tech.engineer.07', title: 'Learn the networking stack', keyResult: 'Design notes written', target: 5, unit: 'notes', approval: 'draft' },
  { person: 'tech.engineer.03', title: 'Pilot the new deploy pipeline', keyResult: 'Services on the pipeline', target: 4, unit: 'services', approval: 'submitted', ago: 2 },
  { person: 'tech.engineer.05', title: 'Document the access model', keyResult: 'Pages written', target: 10, unit: 'pages', approval: 'submitted', ago: 1 },
  { person: 'tech.engineer.06', title: 'Cut the flaky tests', keyResult: 'Flaky tests fixed', target: 20, unit: 'tests', approval: 'submitted', ago: 4 },
  { person: 'product.member.02', title: 'Run a pricing experiment', keyResult: 'Experiments completed', target: 3, unit: 'experiments', approval: 'submitted', ago: 2 },
  { person: 'people.hr.admin.a', title: "Prepare next half's review cycle", keyResult: 'Set-up steps done', target: 10, unit: 'steps', approval: 'draft' },
];

export function writeDrafts(w: SeedWriter, org: Org, drafts: readonly DraftPlan[] = DRAFTS): void {
  const A = org.asOf;
  const q = quarterOf(A);
  const at = (day: DayNumber, hh: number, mm = 0) => ist(day, hh, mm);
  for (const [i, d] of drafts.entries()) {
    const person = org.id(d.person);
    const manager = org.managerOn(d.person, A) ?? 'tech.head';
    const objective = seedId('ws_objective', 'draft', d.person, i);
    const created = at(A - (d.ago ?? 0) - 3, 10, 20 + i);
    const sentDay = weekdayOnOrBefore(A - (d.ago ?? 0));
    const submitted = d.ago === undefined ? null : at(sentDay, 11, 5 + i);
    const decided = d.approval === 'returned' && d.ago !== undefined ? at(weekdayOnOrBefore(Math.min(A, sentDay + 1)), 15, 30) : null;
    const updated = decided ?? submitted ?? created;
    w.insert('ws_objective', {
      id: objective,
      level: 'individual',
      owner_person_id: person,
      ...(parentOf(org, d.person, 20 + i) === null ? {} : { parent_objective_id: parentOf(org, d.person, 20 + i) }),
      title: d.title,
      description: '',
      period_key: q.key,
      period_from: isoDate(q.from),
      period_to: isoDate(q.to),
      state: 'draft',
      status: 'on_track',
      weight: 0,
      approval_state: d.approval,
      ...(submitted === null ? {} : { submitted_at: submitted }),
      ...(decided === null ? {} : { decided_by_person_id: org.id(manager), decided_at: decided, decision_note: d.note ?? null }),
      created_by_person_id: person,
      created_at: created,
      updated_at: updated,
    });
    const krId = seedId('ws_key_result', 'draft', d.person, i);
    w.insert('ws_key_result', {
      id: krId,
      objective_id: objective,
      title: d.keyResult,
      metric: 'number',
      unit: d.unit,
      start_value: 0,
      target_value: d.target * TH,
      current_value: 0,
      weight: TH,
      owner_person_id: person,
      ordinal: 0,
      state: 'active',
      created_at: created,
      updated_at: created,
    });
    const log: { at: string; actor: string; action: string; summary: string }[] = [
      { at: created, actor: person, action: 'created', summary: 'Created this goal as a draft' },
      { at: created, actor: person, action: 'key_result_added', summary: `Added the key result "${d.keyResult}"` },
    ];
    if (submitted !== null) log.push({ at: submitted, actor: person, action: 'submitted', summary: 'Submitted it for approval' });
    if (decided !== null) log.push({ at: decided, actor: org.id(manager), action: 'returned', summary: 'Returned it with a note for the owner to change' });
    for (const [j, entry] of log.entries()) {
      w.insert('ws_activity', { id: seedId('ws_activity', objective, j), entity_kind: 'objective', entity_id: objective, actor_person_id: entry.actor, action: entry.action, summary: entry.summary, created_at: entry.at });
    }
  }
}

/** The target writer of the showcase: one target of a person for a quarter, with its entries (the owner demo uses it too, db/seed/owner-demo.ts). */
export interface TargetShape { person: string; metric: string; unit: 'number' | 'percent'; direction: 'higher' | 'lower'; aggregation: 'sum' | 'latest'; cadence: 'weekly' | 'monthly'; target: number }
export function targetWriter(w: SeedWriter, org: Org) {
  const A = org.asOf;
  const at = (day: DayNumber, hh: number, mm = 0) => ist(day, hh, mm);
  const managerOf = (key: string): string => org.managerOn(key, A) ?? 'tech.head';
  const target = (t: TargetShape, plan: number, quarter: Quarter, key: string, quiet: number, counted?: readonly { day: DayNumber; value: number }[], counts?: boolean): void => {
    const subject = org.id(t.person);
    // a target of the running quarter may count toward a goal of that quarter (a realistic share of them do); the quarters that are over are left as they were
    const goal = counts === true ? targetGoal(w, org, t.person, t.metric, quarter.key) : null;
    const id = seedId('ws_target', 'showcase', key);
    const created = at(quarter.from - 2, 14, 10);
    w.insert('ws_target', {
      id,
      subject_person_id: subject,
      metric_name: t.metric,
      unit: t.unit,
      direction: t.direction,
      aggregation: t.aggregation,
      cadence: t.cadence,
      period_label: `Q${quarter.key.slice(6)} ${quarter.key.slice(0, 4)}`, // as the app names a quarter: "Q4 2026"
      period_from: isoDate(quarter.from),
      period_to: isoDate(quarter.to),
      target_value: t.target * TH,
      set_by_person_id: org.id(managerOf(t.person)),
      state: 'active',
      ...(goal === null ? {} : { objective_id: goal }),
      created_at: created,
      updated_at: created,
    });
    const r = rng(`showcase|${key}`);
    const lastDay = Math.min(quarter.to, A - 1 - quiet);
    let days: DayNumber[] = [];
    if (counted !== undefined) {
      days = counted.map((c) => c.day);
    } else if (t.cadence === 'weekly') {
      // Wednesdays from the second week; a few missed in the middle
      for (let d = quarter.from + 5; d <= lastDay; d++) if (isoWeekday(d) === 3) days.push(d);
      days = days.filter((_, i) => !(i > 0 && i < days.length - 1 && r.chance(0.1)));
    } else {
      // the last working day of each month that has ended
      const [y, m] = isoDate(quarter.from).split('-').map(Number) as [number, number];
      for (let k = 0; k < 12; k++) {
        const index = y * 12 + (m - 1) + k + 1;
        let end = parseIsoDate(`${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`) - 1;
        while (isoWeekday(end) > 5) end--;
        if (end > lastDay || end > quarter.to) break;
        days.push(end);
      }
    }
    const n = days.length;
    let values: number[];
    if (counted !== undefined) {
      values = counted.map((c) => c.value);
    } else if (t.aggregation === 'sum') {
      const parts = days.map(() => 0.75 + r.next() * 0.5);
      const whole = parts.reduce((a, b) => a + b, 0);
      values = parts.map((p) => Math.max(0, Math.round((plan * p) / whole)));
      if (n > 0) {
        values[n - 1] = Math.max(0, (values[n - 1] as number) + (plan - values.reduce((a, b) => a + b, 0)));
        const off = plan - values.reduce((a, b) => a + b, 0);
        if (off !== 0) values[0] = (values[0] as number) + off; // spread a large correction rather than leave a spike on the last entry
      }
    } else {
      // a level that closes in on the plan: up to it for a higher-is-better target, down to it for a ceiling
      const step = Math.abs(plan) * 0.06 * (n - 1);
      const first = t.direction === 'lower' ? plan + step : plan - step;
      values = days.map((_, i) => Math.round(first + ((plan - first) * i) / Math.max(1, n - 1) + (r.next() * 0.8 - 0.4)));
      if (n > 0) values[n - 1] = plan;
    }
    for (const [i, day] of days.entries()) {
      w.insert('ws_target_entry', {
        id: seedId('ws_target_entry', id, i),
        target_id: id,
        entry_on: isoDate(day),
        value: (values[i] as number) * TH,
        note: '',
        entered_by_person_id: subject,
        created_at: at(day, 16, 35 + (day % 20)),
        updated_at: at(day, 16, 35 + (day % 20)),
      });
    }
  };
  return target;
}

export function writeShowcase(w: SeedWriter, org: Org): void {
  const { goal, weights, q, A } = goalWriter(w, org);
  const last = quarterOf(A, 1);
  const plans = meetingPlans(org);
  // people the seed's own plans already give goals (or targets) keep theirs: more would take their weights past 100 or repeat a metric
  const seededGoals = new Set(PLANS.map((p) => p.key));
  const seededClosed = new Set(PLANS.filter((p) => p.closed !== undefined).map((p) => p.key));
  const seededTargets = new Set(PLANS.filter((p) => p.targets.length > 0).map((p) => p.key));
  const genericPeople: string[] = [];
  const counter = new Map<string, number>();
  const next = (person: string, closed: boolean): number => {
    const k = `${closed ? 'last' : 'now'}|${person}`;
    const n = counter.get(k) ?? 0;
    counter.set(k, n + 1);
    return n;
  };
  for (const plan of [...GOALS, ...OTHER_GOALS]) {
    if (seededGoals.has(plan.person)) continue;
    const n = next(plan.person, false);
    goal(plan, n, q, false, { parent: parentOf(org, plan.person, n) });
  }
  for (const plan of LAST_GOALS) if (!seededClosed.has(plan.person)) goal(plan, next(plan.person, true), last, true);
  const earlier = quarterOf(A, 2);
  const earlierCount = new Map<string, number>();
  for (const plan of EARLIER_GOALS) {
    const n = earlierCount.get(plan.person) ?? 0;
    earlierCount.set(plan.person, n + 1);
    goal(plan, n, earlier, true, { era: 'earlier' });
  }
  // everyone else of the working departments
  const planned = new Set([...GOALS, ...OTHER_GOALS].map((plan) => plan.person));
  const generic = org.people.filter(
    (p) => p.status === 'active' && GENERIC[p.spec.dept] !== undefined && p.spec.manager !== undefined && !p.spec.key.endsWith('.head') && !seededGoals.has(p.spec.key) && !planned.has(p.spec.key),
  );
  const share = Math.min(1, (A - q.from + 1) / (q.to - q.from + 1));
  for (const person of generic) {
    const pool = GENERIC[person.spec.dept] ?? [];
    const h = Number.parseInt(seedId('generic', person.spec.key).slice(0, 8), 16);
    const [title, keyResult] = pool[h % pool.length] as readonly [string, string];
    const status: Status = h % 10 < 7 ? 'on_track' : h % 10 < 9 ? 'at_risk' : 'off_track';
    const pace = status === 'on_track' ? 1.05 : status === 'at_risk' ? 0.8 : 0.55;
    const now = Math.max(6, Math.min(97, Math.round(100 * share * pace * (0.9 + ((h >>> 8) % 20) / 100))));
    const n = next(person.spec.key, false);
    goal({ person: person.spec.key, title, weight: 100, keyResults: [kr(keyResult, 'percent', 0, 100, now, status === 'at_risk' ? 'stall' : 'steady', { status })] }, n, q, false, { parent: parentOf(org, person.spec.key, n) });
  }
  genericPeople.push(...generic.filter((p, i) => i % 2 === 0).map((p) => p.spec.key));
  writeDrafts(w, org);
  for (const [key, sum] of weights) if (sum !== 100) throw new Error(`seed: ${key} has goal weights adding to ${sum}, not 100`);

  // ---- targets
  const elapsed = Math.min(1, (A - q.from + 1) / (q.to - q.from + 1));
  const target = targetWriter(w, org);
  for (const t of TARGETS) {
    if (seededTargets.has(t.person)) continue;
    const frac = t.aggregation === 'sum' ? Math.min(1.2, (t.share * elapsed) / REFERENCE_ELAPSED) : t.share;
    target(t, Math.round(t.target * frac), q, `now.${t.person}.${t.metric}`, t.quiet ?? 0, t.heldMeetings === undefined ? undefined : heldByWeek(plans, t.person, q.from, q.to, A), true);
  }
  for (const person of genericPeople) {
    const dept = org.get(person).spec.dept;
    const metric = GENERIC_TARGETS[dept] ?? '';
    const h = Number.parseInt(seedId('generic-target', person).slice(0, 8), 16);
    const t: TargetPlan = { person, metric, unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 50, share: 0.6 + (h % 40) / 100 };
    const frac = Math.min(1.2, (t.share * elapsed) / REFERENCE_ELAPSED);
    target(t, Math.round(t.target * frac), q, `now.${person}.${metric}`, 0, undefined, true);
  }
  // The closed targets of the last quarter and of the one before it. A count of the manager's 1:1s is read off the meetings themselves, so the target
  // and the 1:1s module give one figure; the others are plans, the earlier quarter's reaching a different share of its own goal (some more, some less).
  const meetingsMetric = TARGETS.find((t) => t.heldMeetings === true)?.metric;
  for (const [person, metric, goalValue, share] of LAST_TARGETS) {
    const plain = { person, metric, unit: 'number' as const, direction: 'higher' as const, aggregation: 'sum' as const, cadence: 'weekly' as const };
    const counts = (quarter: Quarter) => (metric === meetingsMetric ? heldByWeek(plans, person, quarter.from, quarter.to, A) : undefined);
    target({ ...plain, target: goalValue }, Math.round(goalValue * share), last, `last.${person}.${metric}`, 0, counts(last));
    const h = hashOf(`earlier-target|${person}|${metric}`);
    const reached = Math.min(1.05, Math.max(0.35, share * (0.7 + (h % 60) / 100)));
    const earlierGoal = Math.round(goalValue * 0.92);
    target({ ...plain, target: earlierGoal }, Math.round(earlierGoal * reached), earlier, `earlier.${person}.${metric}`, 0, counts(earlier));
  }
}
