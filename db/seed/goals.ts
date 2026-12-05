// D26's loop (08 §A2 "D26"; WI-LL-07): company objectives for each half the seeded quarters fall in, 2–5 key
// results per team per quarter (CFG-054), the pod members' KPI links, and Tech's and Product's outcome goals in every
// state: last quarter's judged or dropped, this quarter's agreed, proposed, drafted or dropped, with evidence links.
// Objectives, key results and KPI links are plain; goals, their versions and evidence hold content.
import { COMPANY_SETTINGS_SEED, performanceYear } from '@pms/contracts/config';
import { planAssignment, writeAssignment } from './assignments.ts';
import type { Participant, SeedCycle } from './cycles.ts';
import { rng, seedId } from './ids.ts';
import { type Org, programmeId } from './org.ts';
import { programmeVersionId } from './programmes.ts';
import { SEED_EMAIL_DOMAIN } from './personas.ts';
import type { DeptKey } from './roster.ts';
import { type DayNumber, isoDate, ist } from './time.ts';
import { sealedRow, type SeedWriter } from './writer.ts';

const OBJECTIVES = [
  { title: 'Grow revenue from returning customers', description: 'Make the product and its campaigns worth coming back to.' },
  { title: 'Ship reliably and learn from every release', description: 'Fewer incidents, faster recovery, and decisions backed by data.' },
];
const KEY_RESULTS: Readonly<Record<'tech' | 'product' | 'marketing', readonly string[]>> = {
  tech: ['Cut p95 page load to under 2 seconds on the main flows', 'Reduce production incidents by a third', 'Automate the release checklist end to end'],
  product: ['Launch the self-serve onboarding flow', 'Raise the share of weekly active accounts to 40%'],
  marketing: ['Hold blended ROAS at 3.0 or better', 'Produce 120 new ads a month across the pods', 'Lift returning-customer revenue by 15%'],
};
const GOALS = [
  { problem: 'Reviews wait days for a second reviewer.', intendedValue: 'Changes reach production within a day of approval.', howWeKnow: 'Median review wait under 8 working hours.' },
  { problem: 'The onboarding flow loses half of new accounts.', intendedValue: 'More new accounts finish set-up unaided.', howWeKnow: 'Completion rises from 50% to 65%.' },
  { problem: 'Alerts are noisy, so real incidents are missed.', intendedValue: 'On-call engineers trust every page they get.', howWeKnow: 'Fewer than 2 false pages a week.' },
  { problem: 'Release notes are written at the last minute.', intendedValue: 'Customers learn about changes before they land.', howWeKnow: 'Notes published 2 days ahead for every release.' },
  { problem: 'Support tickets repeat the same three questions.', intendedValue: 'Customers find answers without waiting.', howWeKnow: 'Those tickets fall by 30%.' },
];
const JUDGEMENTS = ['Delivered in full and measured as agreed.', 'Partly delivered; the measure moved but missed the target.', 'Delivered late but with the intended effect.'];

type GoalState = 'draft' | 'proposed' | 'agreed' | 'judged' | 'dropped';

/** This quarter's goals for the personas (§A4.1a) and one colleague each, so every state shows in both programmes
 * whatever the draws give everyone else (last quarter's are judged or dropped). */
const SHOWCASE: Readonly<Record<string, readonly GoalState[]>> = {
  'tech.engineer.07': ['agreed', 'agreed', 'proposed'],
  'tech.engineer.08': ['agreed', 'draft', 'dropped'],
  'product.member.01': ['agreed', 'draft', 'dropped'],
  'product.member.02': ['agreed', 'proposed'],
};

const keyResultId = (dept: string, quarter: string, ordinal: number) => seedId('key_result', dept, quarter, ordinal);

/** Objectives, key results and KPI links for the quarters of the seeded goals cycles. */
export function writeObjectives(w: SeedWriter, org: Org, cycles: readonly SeedCycle[]): void {
  const fyText = (k: string) => Number.parseInt(k.slice(2, 6), 10);
  const quarters = [...new Map(cycles.filter((c) => c.family === 'goals' && c.state !== 'scheduled').map((c) => [c.periodKey, c.period])).entries()];
  const setBy = org.id('leadership.member.a');
  const halves = new Set<string>();
  for (const [quarter, period] of quarters) {
    const fy = fyText(quarter);
    const year = performanceYear(COMPANY_SETTINGS_SEED.calendar, fy);
    const h1 = period.end <= year.h1.end;
    const half = { key: `FY${fy}-${h1 ? 'H1' : 'H2'}`, from: h1 ? year.h1.start : year.h1.end + 1, to: h1 ? year.h1.end : year.full.end };
    const published = ist(half.from - 7, 10, 0);
    if (!halves.has(half.key)) {
      halves.add(half.key);
      OBJECTIVES.forEach((o, i) => {
        w.insert('objective', {
          id: seedId('objective', half.key, i + 1),
          period_key: half.key,
          period_from: isoDate(half.from),
          period_to: isoDate(half.to),
          company_settings_version_id: org.settingsId,
          ordinal: i + 1,
          title: o.title,
          description: o.description,
          state: 'published',
          set_by_person_id: setBy,
          published_at: published,
          created_at: published,
          updated_at: published,
        });
      });
    }
    const krAt = ist(period.start - 3, 11, 0);
    for (const dept of ['tech', 'product', 'marketing'] as const) {
      KEY_RESULTS[dept].forEach((title, i) => {
        w.insert('key_result', {
          id: keyResultId(dept, quarter, i + 1),
          objective_id: seedId('objective', half.key, (i % OBJECTIVES.length) + 1),
          org_unit_id: org.deptId[dept],
          period_key: quarter,
          period_from: isoDate(period.start),
          period_to: isoDate(period.end),
          ordinal: i + 1,
          title,
          state: 'published',
          set_by_person_id: org.id(org.headOf(dept)),
          published_at: krAt,
          created_at: krAt,
          updated_at: krAt,
        });
      });
    }
    // The pod members' KPIs, each linked to a Marketing key result (CFG-059)
    const linkAt = ist(period.start, 12, 0);
    for (const p of org.people) {
      const profile = p.spec.profile;
      if (!profile || profile === 'pod_manager' || p.status === 'exited') continue;
      const metrics = profile === 'media_buyer' ? ['ad_spend', 'roas'] : ['ads_produced', 'winner_ads'];
      for (const metric of metrics) {
        w.insert('kpi_link', {
          subject_person_id: p.id,
          programme_id: programmeId('perf-marketing-weekly'),
          period_key: quarter,
          metric_key: metric,
          key_result_id: keyResultId('marketing', quarter, metric === 'roas' || metric === 'ad_spend' ? 1 : 2),
          set_by_person_id: org.id(p.spec.manager ?? 'marketing.head'),
          created_at: linkAt,
          updated_at: linkAt,
        });
      }
    }
  }
}

/** Every goals-cycle assignment, and the goals behind them. */
export function writeGoals(w: SeedWriter, org: Org, cycles: readonly SeedCycle[]): void {
  for (const cycle of cycles) {
    if (cycle.family !== 'goals' || cycle.state === 'scheduled') continue;
    const [setting, review] = cycle.components;
    if (!setting || !review) continue;
    for (const p of cycle.participants) {
      if (p.eligibility !== 'eligible') continue;
      const states = goalStates(cycle, p);
      const agreedDays = writePersonGoals(w, org, cycle, p, states);
      // Goal setting is done when a goal is agreed; the review when every agreed goal is judged
      const plannedSetting = planAssignment(org, cycle, setting, p);
      const firstAgreed = agreedDays[0];
      if (plannedSetting.plan.state === 'waived') writeAssignment(w, org, plannedSetting.plan);
      else if (firstAgreed !== undefined) {
        writeAssignment(w, org, { ...plannedSetting.plan, state: 'submitted', startedAt: ist(firstAgreed - 1, 14, 0), submittedAt: ist(firstAgreed, 16, 0) });
      } else {
        const win = cycle.windows.get('goal_setting');
        writeAssignment(w, org, { ...plannedSetting.plan, state: win?.state === 'closed' ? 'missed' : 'pending' });
      }
      const reviewWin = cycle.windows.get('goal_review');
      const plannedReview = planAssignment(org, cycle, review, p);
      if (plannedReview.plan.state === 'waived' || reviewWin?.state !== 'closed' || agreedDays.length === 0) {
        writeAssignment(w, org, { ...plannedReview.plan, state: plannedReview.plan.state === 'waived' ? 'waived' : reviewWin?.state === 'closed' ? 'missed' : 'pending' });
      } else {
        const judged = (reviewWin.dueDay as DayNumber) - 5;
        writeAssignment(w, org, { ...plannedReview.plan, state: 'submitted', startedAt: ist(judged - 1, 14, 0), submittedAt: ist(judged, 17, 0) });
      }
    }
  }
}

function goalStates(cycle: SeedCycle, p: Participant): GoalState[] {
  const closed = cycle.windows.get('goal_review')?.state === 'closed';
  const showcase = SHOWCASE[p.person.spec.key];
  const r = rng(`goals|${cycle.id}|${p.person.spec.key}`);
  const count = r.int(1, 3);
  return Array.from({ length: showcase && !closed ? showcase.length : count }, (_, i) => {
    if (showcase && !closed) return showcase[i] ?? 'agreed';
    const u = r.next();
    if (closed) return u < 0.1 ? 'dropped' : 'judged';
    return u < 0.78 ? 'agreed' : u < 0.88 ? 'proposed' : u < 0.96 ? 'draft' : 'dropped';
  });
}

/** Writes one person's goals for the cycle's quarter; returns the days their agreed goals were agreed, in order. */
function writePersonGoals(w: SeedWriter, org: Org, cycle: SeedCycle, p: Participant, states: readonly GoalState[]): DayNumber[] {
  const setting = cycle.windows.get('goal_setting');
  const review = cycle.windows.get('goal_review');
  if (!setting || !review) return [];
  const s = p.person.spec;
  const r = rng(`goal-rows|${cycle.id}|${s.key}`);
  const on = isoDate(cycle.period.end); // the business date that picks the key (§12.2)
  const reviewer = org.id(p.reviewer);
  const agreedDays: DayNumber[] = [];
  const dept = s.dept as DeptKey;
  const krCount = dept === 'tech' || dept === 'product' ? KEY_RESULTS[dept].length : 0;
  states.forEach((drawn, i) => {
    const id = seedId('goal', cycle.id, s.key, i + 1);
    const content = JSON.stringify(GOALS[r.int(0, GOALS.length - 1)]);
    // Drafted in the goal-setting window, agreed a few days later; nothing happens on or after the as-of day
    const drafted = setting.openDay + r.int(0, 6);
    const agreed = drafted + r.int(1, 4);
    const kr = krCount > 0 && r.chance(0.8) ? keyResultId(dept, cycle.periodKey, r.int(1, krCount)) : null;
    if (drafted >= org.asOf) return;
    const state: GoalState = agreed >= org.asOf && (drawn === 'agreed' || drawn === 'judged') ? 'proposed' : drawn;
    const everAgreed = agreed < org.asOf && (state === 'agreed' || state === 'judged' || (state === 'dropped' && i % 2 === 0));
    const judgedDay = review.dueDay - 5;
    const version = { draft: 1, proposed: 2, agreed: 3, judged: 4, dropped: everAgreed ? 4 : 2 }[state];
    const droppedDay = Math.min(org.asOf - 1, (everAgreed ? agreed : drafted) + 10);
    const updated = state === 'judged' ? ist(judgedDay, 17, 0) : state === 'dropped' ? ist(droppedDay, 10, 0) : ist(everAgreed ? agreed : drafted, 16, 0);
    w.insert(
      'goal',
      {
        id,
        programme_id: programmeId(cycle.programme),
        programme_version_id: programmeVersionId(cycle.programme),
        cycle_id: cycle.id,
        subject_person_id: p.person.id,
        accountable_person_id: reviewer,
        period_key: cycle.periodKey,
        ordinal: i + 1,
        key_result_id: kr,
        state,
        current_seq: everAgreed ? 1 : 0,
        draft_ct: everAgreed ? null : sealedRow('goal', 'draft_ct', id, version, content, on),
        draft_author_person_id: everAgreed ? null : p.person.id,
        delivery_point: state === 'judged' ? r.int(1, 3) : null,
        judgement_ct: state === 'judged' ? sealedRow('goal', 'judgement_ct', id, version, JUDGEMENTS[r.int(0, JUDGEMENTS.length - 1)] ?? '', on) : null,
        judged_by_person_id: state === 'judged' ? reviewer : null,
        judged_at: state === 'judged' ? ist(judgedDay, 17, 0) : null,
        drop_reason_code: state === 'dropped' ? 'priority_changed' : null,
        created_at: ist(drafted, 11, 0),
        updated_at: updated,
        version,
      },
      'content',
    );
    if (!everAgreed) return;
    agreedDays.push(agreed);
    w.insert(
      'goal_version',
      {
        goal_id: id,
        seq: 1,
        subject_person_id: p.person.id,
        content_ct: sealedRow('goal_version', 'content_ct', id, 1, content, on),
        key_result_id: kr,
        agreed_by_person_id: reviewer,
        agreed_at: ist(agreed, 16, 0),
      },
      'content',
    );
    if (state === 'judged' || r.chance(0.4)) {
      const evidenceId = seedId('evidence', id, 1);
      w.insert(
        'evidence',
        {
          id: evidenceId,
          goal_id: id,
          subject_person_id: p.person.id,
          kind: 'link',
          url_ct: sealedRow('evidence', 'url_ct', evidenceId, 1, `https://docs.${SEED_EMAIL_DOMAIN}/goals/${id.slice(0, 8)}`, on),
          label_ct: sealedRow('evidence', 'label_ct', evidenceId, 1, 'Progress notes', on),
          added_by_person_id: p.person.id,
          state: 'active',
          created_at: ist(agreed + 1, 10, 0),
          updated_at: ist(agreed + 1, 10, 0),
        },
        'content',
      );
    }
  });
  agreedDays.sort((a, b) => a - b);
  return agreedDays;
}
