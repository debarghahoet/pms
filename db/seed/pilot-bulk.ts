// The pilot's fuller demo (pilot branch only; docs/dev/pilot.md): KPIs from each person's manager and of their own, check-ins, ratings and
// self feedback for every active member of Tech, Product and Marketing whom the curated layer (pilot.ts) leaves out, so every manager has a
// team to rate and every person a page to show. Applied after seed-pilot.sql, from its own file (`db/tools/seed.mjs --pilot-bulk` writes
// seed-pilot-bulk.sql). Insert-only, synthetic and deterministic as the rest of the seed; every free text sealed. The curated personas keep
// their rows: nobody of pilot.ts gets a row here, and the reports of the curated managers are rated in full, so the demo inbox's counts
// ("Rate 3 KPIs for November") stay true. Elsewhere a quarter of the monthly KPIs leave November unrated: a rating due, for the reminders.
import { PILOT_SF_LEGACY_QUESTIONS } from '@pms/contracts/api';
import { addMonths, type PilotCheckinKind, periodIdOf, periodOf, type PilotPeriodKind } from '../../packages/contracts/api/pilot-periods.ts';
import { rng, seedId } from './ids.ts';
import type { Org } from './org.ts';
import { at, KPI_PLANS, type Level, monthId, monthStart, NOTIFICATION_PLANS, noteText, PRODUCT_QUESTION_IDS, ratingText, SELF_FEEDBACK_PLANS } from './pilot.ts';
import { PRODUCT_QUESTIONS, type KpiText } from './pilot-text.ts';
import type { DeptKey } from './roster.ts';
import { type DayNumber, isoDate, parseIsoDate } from './time.ts';
import { sealedRow, SeedWriter } from './writer.ts';

type Team = Extract<DeptKey, 'tech' | 'product' | 'marketing'>;

interface TeamPlan {
  readonly assigned: readonly KpiText[];
  readonly own: readonly KpiText[];
  /** The period most of the team's KPIs are rated for, and the one some are rated for instead. */
  readonly period: PilotPeriodKind;
  readonly otherPeriod: PilotPeriodKind;
  readonly checkin: PilotCheckinKind;
  /** Self feedback answers, one set per variant, in the order of the questions the department asks. */
  readonly answers: readonly (readonly string[])[];
}

export const BULK_TEAMS: Readonly<Record<Team, TeamPlan>> = {
  tech: {
    assigned: [
      { title: 'Keep the service error rate under the agreed limit', description: 'Watch the error dashboard each week and fix the top cause before it grows.' },
      { title: 'Close the security findings for your service', description: 'Fix the open findings from the last review, the high ones first.' },
      { title: 'Ship the features planned for your squad this cycle', description: 'Deliver the agreed items, and say early when one is at risk.' },
      { title: 'Raise test coverage on the code you own', description: 'Add tests where changes break most often, and keep new code covered.' },
      { title: 'Review pull requests within one working day', description: 'Pick up the reviews assigned to you within a day, or hand them on.' },
      { title: 'Write the runbook for your service', description: 'One page the on-call engineer can follow for the three most common incidents.' },
      { title: 'Cut the page load time of the dashboard', description: 'Find the slowest calls and agree a target with the product manager.' },
      { title: 'Retire the old reporting jobs', description: 'Move the remaining reports to the new pipeline and switch the old jobs off.' },
    ],
    own: [
      { title: 'Learn the cloud cost tools', description: 'Understand what our services cost and suggest one saving.' },
      { title: 'Pair with someone from another squad each month', description: 'Spend a few hours on their code to learn how the other side works.' },
      { title: 'Write one internal blog post', description: 'Share something I learned this quarter with the wider team.' },
      { title: 'Get better at estimating', description: 'Compare my estimates with the time things took, and adjust.' },
    ],
    period: 'monthly',
    otherPeriod: 'quarterly',
    checkin: 'monthly',
    answers: [
      ['The release went out on time, and the follow-up fixes were small.', 'Waiting on reviews from another team slowed two changes.', 'Writing smaller pull requests so reviews are quicker.'],
      ['The new alerts caught a problem before customers noticed it.', 'Context switching between support and project work.', 'Designing systems, not only coding them.'],
      ['Closed most of the security findings ahead of the deadline.', 'A flaky test suite cost a few days this month.', 'Speaking up earlier when a date is at risk.'],
    ],
  },
  product: {
    assigned: [
      { title: 'Ship the quarter’s roadmap items on time', description: 'Deliver the items agreed at planning, and flag slips in the weekly update.' },
      { title: 'Run customer interviews every month', description: 'Talk to customers, write up the themes and share them with the team.' },
      { title: 'Keep the product requirement documents current', description: 'Update each document after every review, so nobody builds from an old version.' },
      { title: 'Improve activation for new users', description: 'Find where new users drop off and agree one change to test.' },
      { title: 'Prepare the monthly product review', description: 'Collect results, decisions and lessons in one short document.' },
      { title: 'Work with support on the top requests', description: 'Review the most common support requests and decide what to build or fix.' },
    ],
    own: [
      { title: 'Learn SQL for my own analysis', description: 'Answer my own questions about usage without waiting for an analyst.' },
      { title: 'Shadow the sales team for a week', description: 'Hear what customers ask for before they buy.' },
      { title: 'Read one product book a month', description: 'Share the most useful idea from each with the team.' },
    ],
    period: 'quarterly',
    otherPeriod: 'monthly',
    checkin: 'quarterly',
    answers: [
      ['The new onboarding flow launched and early numbers look good.', 'Getting time with engineering for discovery work.', 'Users want fewer steps before they see their first result.', 'Writing shorter documents the whole team will read.'],
      ['Customer interviews gave us three clear themes.', 'Priorities changed twice in the quarter.', 'Most users never open the settings page.', 'Saying no to requests that do not fit the roadmap.'],
    ],
  },
  marketing: {
    assigned: [
      { title: 'Publish the content calendar on time', description: 'Plan the month’s posts and articles and publish them on the agreed dates.' },
      { title: 'Grow qualified leads from campaigns', description: 'Run the planned campaigns and report what each one brought in.' },
      { title: 'Keep the brand guidelines in every asset', description: 'Check each asset against the guidelines before it goes out.' },
      { title: 'Launch the new landing pages', description: 'Brief, review and publish the pages for this cycle’s campaigns.' },
      { title: 'Report campaign results every month', description: 'One page with what ran, what it cost and what it brought in.' },
      { title: 'Improve email open rates', description: 'Test subject lines and send times, and keep what works.' },
    ],
    own: [
      { title: 'Learn the analytics tool properly', description: 'Build my own reports instead of asking for them.' },
      { title: 'Build a swipe file of good campaigns', description: 'Collect examples from other brands and share the best each month.' },
      { title: 'Improve my video editing', description: 'Edit two short videos a month on my own.' },
    ],
    period: 'monthly',
    otherPeriod: 'quarterly',
    checkin: 'monthly',
    answers: [
      ['The campaign launched on time and beat last month’s numbers.', 'Late approvals pushed two posts back.', 'Planning content further ahead.'],
      ['The landing pages are live and convert better than the old ones.', 'Too many small requests in the same week.', 'Reading campaign data on my own.'],
    ],
  },
};

const TEAMS = Object.keys(BULK_TEAMS) as Team[];

/** The curated layer's people: none of them gets a row here. */
const CURATED = new Set<string>([...KPI_PLANS.map((p) => p.person), ...SELF_FEEDBACK_PLANS.map((p) => p.person)]);
/** The managers the demo inbox names: their reports are rated in full here, so the inbox's counts stay true. */
const INBOX_MANAGERS = new Set<string>(NOTIFICATION_PLANS.filter((p) => p.kind.startsWith('rating')).map((p) => p.person));

const LEVELS = [1, 2, 2, 3, 3, 3, 4, 4] as const;
const roll = (key: string, n: number): number => rng(`pilot-bulk|${key}`).int(0, n - 1);
const pick = <T>(pool: readonly T[], n: number): T => pool[((n % pool.length) + pool.length) % pool.length] as T;

function periodBefore(kind: PilotPeriodKind, month: string): string {
  const current = periodOf(periodIdOf(kind, month));
  if (current === null) throw new Error(`seed: no period of ${kind} at ${month}`);
  return periodIdOf(kind, addMonths(current.first, -1));
}

/** The people this layer is for: active members of the three teams with a manager, outside the curated layer, in roster order. */
export function bulkPeople(org: Org): { key: string; team: Team; manager: string }[] {
  const out: { key: string; team: Team; manager: string }[] = [];
  for (const p of org.people) {
    const team = p.spec.dept as Team;
    if (!TEAMS.includes(team) || CURATED.has(p.spec.key)) continue;
    if (p.status !== 'active' && p.status !== 'on_notice') continue;
    const manager = org.managerOn(p.spec.key, org.asOf);
    if (manager !== undefined) out.push({ key: p.spec.key, team, manager });
  }
  return out;
}

export function writePilotBulk(org: Org): SeedWriter {
  const w = new SeedWriter();
  const A = org.asOf;
  const last = (A - 1) as DayNumber; // nothing after yesterday: the run is made during the as-of day
  const clamp = (day: DayNumber): DayNumber => Math.min(day, last) as DayNumber;
  const sealedOn = isoDate(A);
  const month = (back: number): string => monthId(A, back);
  const hr = org.id('people.hr.admin.a');
  // Marketing's defaults (Tech's and Product's are the curated layer's): monthly, checked in monthly
  w.insert('pilot_department_period', { org_unit_id: org.deptId.marketing, period: 'monthly', checkin: 'monthly', updated_by: hr, created_at: at(A - 20), updated_at: at(A - 20) }, 'content');

  let n = 0;
  for (const [i, person] of bulkPeople(org).entries()) {
    const plan = BULK_TEAMS[person.team];
    const fullyRated = INBOX_MANAGERS.has(person.manager);
    const assignedCount = 2 + (roll(`${person.key}|count`, 3) === 0 ? 1 : 0);
    const ownCount = roll(`${person.key}|own`, 10) < 7 ? 1 : roll(`${person.key}|own2`, 3) === 0 ? 2 : 0;
    const kpis: { text: KpiText; by: string; period: PilotPeriodKind; checkin: PilotCheckinKind }[] = [];
    for (let k = 0; k < assignedCount; k++) {
      const period: PilotPeriodKind = k === 1 ? plan.otherPeriod : k === 2 && i % 4 === 0 ? 'half_yearly' : plan.period;
      const checkin: PilotCheckinKind = k === 1 && i % 5 === 0 ? 'bimonthly' : plan.checkin;
      kpis.push({ text: pick(plan.assigned, i * 3 + k), by: person.manager, period, checkin });
    }
    for (let k = 0; k < ownCount; k++) kpis.push({ text: pick(plan.own, i + k), by: person.key, period: plan.period, checkin: plan.checkin });

    for (const kpi of kpis) {
      n++;
      const id = seedId('pilot_kpi', person.key, kpi.text.title);
      const lastEnded = periodBefore(kpi.period, month(0));
      const endedParts = periodOf(lastEnded) as NonNullable<ReturnType<typeof periodOf>>;
      const madeOn = (Math.min(monthStart(A, 2), parseIsoDate(`${endedParts.first}-01`)) + 3) as DayNumber;
      w.insert(
        'pilot_kpi',
        {
          id,
          person_id: org.id(person.key),
          origin: kpi.by === person.key ? 'own' : 'assigned',
          created_by: org.id(kpi.by),
          title: kpi.text.title,
          description_ct: sealedRow('pilot_kpi', 'description_ct', id, 1, kpi.text.description, sealedOn),
          state: 'active',
          period: kpi.period,
          checkin: kpi.checkin,
          closed_at: null,
          created_at: at(madeOn, 11, 0),
          updated_at: at(madeOn, 11, 0),
        },
        'content',
      );
      // November for everyone; October for half; December for seven in ten (the rest still to write: their check-in is open)
      // (this month's only once a day of it has passed: a note is dated in its own month)
      const notes = [1, ...(roll(`${id}|oct`, 2) === 0 ? [2] : []), ...(roll(`${id}|dec`, 10) < 7 && monthStart(A, 0) <= last ? [0] : [])];
      for (const back of notes) {
        const m = month(back);
        const day = clamp((monthStart(A, back) + (back === 0 ? 11 : 24)) as DayNumber);
        w.insert(
          'pilot_kpi_month',
          {
            kpi_id: id,
            month: m,
            self_ct: sealedRow('pilot_kpi_month', 'self_ct', `${id}:${m}`, 1, noteText(n + back), sealedOn),
            self_at: at(day, 17, 0),
            created_at: at(day, 17, 0),
            updated_at: at(day, 17, 0),
          },
          'content',
        );
      }
      // Ratings: monthly ones October and November (a quarter of them, outside the inbox's managers, leave November to rate); the
      // others the last period that ended. The current period's window is open: half the monthly ones and a third of the quarterly ones are
      // rated already, so My team's Rated column moves; the rest show as To rate.
      // (only once six days of the current period have passed, and never dated before it starts)
      const current = periodIdOf(kpi.period, month(0));
      const currentStart = parseIsoDate(`${(periodOf(current) as NonNullable<ReturnType<typeof periodOf>>).first}-01`);
      const ratedNow =
        last - 6 >= currentStart && (kpi.period === 'monthly' ? roll(`${id}|now`, 2) === 0 : kpi.period === 'quarterly' && roll(`${id}|now`, 3) === 0);
      const periods = [
        ...(kpi.period === 'monthly'
          ? !fullyRated && roll(`${id}|late`, 4) === 0
            ? [periodBefore('monthly', lastEnded)]
            : [periodBefore('monthly', lastEnded), lastEnded]
          : [lastEnded]),
        ...(ratedNow ? [current] : []),
      ];
      for (const periodId of periods) {
        const parts = periodOf(periodId) as NonNullable<ReturnType<typeof periodOf>>;
        const ratedOn = periodId === current ? ((last - roll(`${id}|nowday`, 6)) as DayNumber) : clamp((parseIsoDate(`${addMonths(parts.last, 1)}-01`) + 5) as DayNumber);
        const level = pick(LEVELS, roll(`${id}|level|${periodId}`, LEVELS.length)) as Level;
        const withComment = roll(`${id}|comment|${periodId}`, 4) !== 0;
        w.insert(
          'pilot_kpi_rating',
          {
            kpi_id: id,
            period_id: periodId,
            level,
            comment_ct: withComment ? sealedRow('pilot_kpi_rating', 'comment_ct', `${id}:${periodId}`, 1, ratingText(level, n), sealedOn) : null,
            rated_by: org.id(person.manager),
            rated_at: at(ratedOn, 16, 0),
            created_at: at(ratedOn, 16, 0),
            updated_at: at(ratedOn, 16, 0),
          },
          'content',
        );
      }
    }

    // Self feedback from a third of them: some asked for by the manager, half of those answered replied to
    if (roll(`${person.key}|sf`, 3) !== 0) continue;
    const id = seedId('pilot_self_feedback', person.key);
    const submittedOn = clamp((A - 3 - roll(`${person.key}|sfday`, 18)) as DayNumber);
    const asked = roll(`${person.key}|asked`, 2) === 0;
    const askedOn = (submittedOn - 4) as DayNumber;
    const replied = roll(`${person.key}|replied`, 2) === 0;
    const repliedOn = clamp((submittedOn + 2) as DayNumber);
    const questions = person.team === 'product' ? PRODUCT_QUESTIONS.map((text, q) => ({ id: PRODUCT_QUESTION_IDS[q] as string, text })) : PILOT_SF_LEGACY_QUESTIONS;
    const answers = pick(plan.answers, i);
    w.insert(
      'pilot_self_feedback',
      {
        id,
        person_id: org.id(person.key),
        requested_by: asked ? org.id(person.manager) : null,
        request_note_ct: null,
        requested_at: asked ? at(askedOn, 9, 30) : null,
        state: 'submitted',
        answers_ct: sealedRow('pilot_self_feedback', 'answers_ct', id, 1, JSON.stringify(questions.map((q, a) => ({ questionId: q.id, question: q.text, answer: answers[a] as string }))), sealedOn),
        submitted_at: at(submittedOn, 15, 0),
        reply_ct: replied ? sealedRow('pilot_self_feedback', 'reply_ct', id, 1, 'Thank you for writing this. Let us pick one of these up in our next one to one.', sealedOn) : null,
        replied_by: replied ? org.id(person.manager) : null,
        replied_at: replied ? at(repliedOn, 11, 0) : null,
        created_at: at(asked ? askedOn : submittedOn, asked ? 9 : 15, asked ? 30 : 0),
        updated_at: at(replied ? repliedOn : submittedOn, replied ? 11 : 15, 0),
      },
      'content',
    );
  }
  return w;
}
