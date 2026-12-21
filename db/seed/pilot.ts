// The pilot's demo layer (pilot branch only; docs/dev/pilot.md): KPIs with their monthly notes and period ratings, self feedback, and the
// org tree's pods, heads, positions and one override per department (pilot-org.ts), for
// the synthetic people the base seed already has, with dates counted back from the as-of day (nothing is dated after it). It is written
// on top of the base seed and applied after it, from its own file (`db/tools/seed.mjs --pilot` writes seed-pilot.sql); the base seed is
// unchanged. Every free text is sealed (`_ct`), so every row of the layer is in the content tier. Synthetic and deterministic: ids come
// from seedId, text from pilot-text.ts, levels from a fixed plan. Role labels only.
import { PILOT_SF_LEGACY_QUESTIONS } from '@pms/contracts/api';
import { addMonths, type PilotCheckinKind, periodIdOf, periodOf, type PilotPeriodKind } from '../../packages/contracts/api/pilot-periods.ts';
import { rng, seedId } from './ids.ts';
import { writeOrgTree } from './pilot-org.ts';
import type { Org } from './org.ts';
import { NOTES, OTHER_PRODUCT, OTHER_TECH, PRODUCT_ASSIGNED, PRODUCT_OWN, PRODUCT_QUESTIONS, RATING_BY_LEVEL, SELF_FEEDBACK_TEXT, TECH_ASSIGNED, TECH_OWN, type KpiText } from './pilot-text.ts';
import { literal } from './sql.ts';
import { type DayNumber, isoDate, ist, parseIsoDate } from './time.ts';
import { sealedRow, SeedWriter } from './writer.ts';

export type Level = 1 | 2 | 3 | 4;

/** The first day of the month `back` months before the month of `day`. */
export function monthStart(day: DayNumber, back = 0): DayNumber {
  const [y, m] = isoDate(day).split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) - back;
  return parseIsoDate(`${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`);
}

/** 'YYYY-MM' of the month `back` months before the month of `day`. */
export const monthId = (day: DayNumber, back = 0): string => isoDate(monthStart(day, back)).slice(0, 7);

/*
 * Every sealed cell takes the as-of day as its business date, which picks the data key: the base seed's content tier uses one active key
 * (data_key allows one), so a KPI made in the half before it must not ask for another year's.
 */

/** An instant at 10:00 IST on `day`, never after the as-of day's own 10:00. */
export const at = (day: DayNumber, hh = 10, mm = 0): string => ist(day, hh, mm);

/** A text of `pool` chosen by `n`, so the same plan gives the same words. */
export const choose = <T>(pool: readonly T[], n: number): T => pool[((n % pool.length) + pool.length) % pool.length] as T;

export function noteText(n: number): string {
  return choose(NOTES, n);
}
export function ratingText(level: Level, n: number): string {
  return choose(RATING_BY_LEVEL[level], n);
}

type Kind = keyof Pick<typeof SELF_FEEDBACK_TEXT, 'tech' | 'product' | 'other'>;

interface SelfFeedbackPlan {
  readonly person: string;
  readonly kind: Kind;
  /** Open: a request from the manager, not yet answered. Otherwise submitted this many days before the as-of day. */
  readonly open?: true;
  readonly submittedDaysAgo?: number;
  /** Submitted in the previous month, on this day of it (instead of `submittedDaysAgo`). */
  readonly submittedPrevMonthDay?: number;
  readonly asked?: { readonly by: string; readonly daysBeforeSubmit: number };
  readonly replied?: { readonly by: string; readonly daysAfter: number };
}

/** The demo's self feedback: an open request, one answered and replied to, and one answered and waiting for a reply. */
export const SELF_FEEDBACK_PLANS: readonly SelfFeedbackPlan[] = [
  { person: 'tech.engineer.07', kind: 'tech', open: true, asked: { by: 'tech.manager.a', daysBeforeSubmit: 0 } },
  { person: 'product.member.01', kind: 'product', submittedPrevMonthDay: 18, asked: { by: 'product.manager.a', daysBeforeSubmit: 4 }, replied: { by: 'product.manager.a', daysAfter: 2 } },
  { person: 'tech.engineer.03', kind: 'other', submittedDaysAgo: 9 },
];

/** Product's own questions (decision P10): ids from seedId, in order. The company set is the migration's. */
export const PRODUCT_QUESTION_IDS: readonly string[] = PRODUCT_QUESTIONS.map((_, i) => seedId('pilot_sf_question', 'product', String(i + 1)));

/** The questions a plan's answers were given to: Product's own set, else the company's (fixed ids and texts). */
const questionsFor = (kind: Kind): readonly { id: string; text: string }[] =>
  kind === 'product' ? PRODUCT_QUESTIONS.map((text, i) => ({ id: PRODUCT_QUESTION_IDS[i] as string, text })) : PILOT_SF_LEGACY_QUESTIONS;

function writeSelfFeedback(w: SeedWriter, org: Org): void {
  const A = org.asOf;
  const sealedOn = isoDate(A);
  const hr = org.id('people.hr.admin.a');
  // R6: Product's set is written only while Product has no questions but the seeded ones (an admin's own set, or a switch back, stays as it is)
  const productOnlySeeded = `NOT EXISTS (SELECT 1 FROM pilot_sf_question x WHERE x.department_id = ${literal(org.deptId.product)} AND x.id NOT IN (${PRODUCT_QUESTION_IDS.map(literal).join(', ')}))`;
  PRODUCT_QUESTIONS.forEach((text, i) => {
    w.insert('pilot_sf_question', { id: PRODUCT_QUESTION_IDS[i] as string, department_id: org.deptId.product, text, position: i + 1, archived: 0, created_by: hr, updated_by: hr, created_at: at(A - 20), updated_at: at(A - 20) }, 'content', productOnlySeeded);
  });
  for (const plan of SELF_FEEDBACK_PLANS) {
    const id = seedId('pilot_self_feedback', plan.person);
    const text = SELF_FEEDBACK_TEXT[plan.kind];
    const open = plan.open === true;
    const submittedOn: DayNumber = plan.submittedPrevMonthDay !== undefined ? monthStart(A, 1) + plan.submittedPrevMonthDay - 1 : A - (plan.submittedDaysAgo ?? 0);
    const askedOn: DayNumber = open ? A - 3 : submittedOn - (plan.asked?.daysBeforeSubmit ?? 0);
    const requested = plan.asked !== undefined;
    const row: Record<string, string | number | null | ReturnType<typeof sealedRow>> = {
      id,
      person_id: org.id(plan.person),
      requested_by: requested ? org.id(plan.asked?.by ?? '') : null,
      request_note_ct: requested ? sealedRow('pilot_self_feedback', 'request_note_ct', id, 1, SELF_FEEDBACK_TEXT.requestNote, sealedOn) : null,
      requested_at: requested ? at(askedOn, 9, 30) : null,
      state: open ? 'requested' : 'submitted',
      answers_ct: open ? null : sealedRow('pilot_self_feedback', 'answers_ct', id, 1, JSON.stringify(questionsFor(plan.kind).map((q, n) => ({ questionId: q.id, question: q.text, answer: text[n] as string }))), sealedOn),
      submitted_at: open ? null : at(submittedOn, 15, 0),
      reply_ct: null,
      replied_by: null,
      replied_at: null,
      created_at: open ? at(askedOn, 9, 30) : requested ? at(askedOn, 9, 30) : at(submittedOn, 15, 0),
      updated_at: open ? at(askedOn, 9, 30) : at(submittedOn, 15, 0),
    };
    if (plan.replied !== undefined) {
      const repliedOn = submittedOn + plan.replied.daysAfter;
      row.reply_ct = sealedRow('pilot_self_feedback', 'reply_ct', id, 1, SELF_FEEDBACK_TEXT.reply, sealedOn);
      row.replied_by = org.id(plan.replied.by);
      row.replied_at = at(repliedOn, 11, 0);
      row.updated_at = at(repliedOn, 11, 0);
    }
    w.insert('pilot_self_feedback', row, 'content');
  }
}

// ---------------------------------------------------------------------------------------------------------------
// KPIs, their monthly notes and their period ratings

/** What is written for one KPI. Months are counted back from the as-of day: 0 is this month, 1 last month, 2 the month before. */
interface KpiPlan {
  readonly person: string;
  readonly by: string;
  readonly text: KpiText;
  readonly period: PilotPeriodKind;
  /** Months with the person's note. */
  readonly notes: readonly number[];
  /**
   * Rate the periods that have ended: the last one that ended, and (monthly only) the one before it. 'last' rates only the last. 'earlier'
   * (monthly only) rates the one before the last that ended and leaves the last unrated: the manager's rating for it is still to do (P12, F1).
   */
  readonly rated: 'none' | 'last' | 'two' | 'earlier';
  /** How often the person writes a check-in (P12); the department's default unless the plan names one. */
  readonly checkin?: PilotCheckinKind;
}

const withCheckin = (plan: Omit<KpiPlan, 'checkin'>, checkin: PilotCheckinKind | undefined): KpiPlan => (checkin === undefined ? plan : { ...plan, checkin });
const tech = (text: KpiText, period: PilotPeriodKind, notes: readonly number[], rated: KpiPlan['rated'], person = 'tech.engineer.07', checkin?: PilotCheckinKind): KpiPlan =>
  withCheckin({ person, by: 'tech.manager.a', text, period, notes, rated }, checkin);
const product = (text: KpiText, period: PilotPeriodKind, notes: readonly number[], rated: KpiPlan['rated'], person = 'product.member.01', checkin?: PilotCheckinKind): KpiPlan =>
  withCheckin({ person, by: 'product.manager.a', text, period, notes, rated }, checkin);
const own = (person: string, text: KpiText, period: PilotPeriodKind, notes: readonly number[], rated: KpiPlan['rated'], checkin?: PilotCheckinKind): KpiPlan =>
  withCheckin({ person, by: person, text, period, notes, rated }, checkin);
const asg = (list: readonly KpiText[], i: number): KpiText => list[i] as KpiText;

/**
 * The demo's KPIs. The Tech engineer's assigned ones are one monthly, one quarterly and one half-yearly; the Product member's are mostly
 * quarterly. The other reports have two or three each and lighter history. What is not yet rated (this month's monthly ones, this quarter's
 * quarterly ones) shows as To rate: its window is open.
 */
export const KPI_PLANS: readonly KpiPlan[] = [
  tech(asg(TECH_ASSIGNED, 0), 'monthly', [2, 1, 0], 'two'),
  tech(asg(TECH_ASSIGNED, 1), 'quarterly', [2, 1, 0], 'last', 'tech.engineer.07', 'bimonthly'),
  tech(asg(TECH_ASSIGNED, 2), 'half_yearly', [2, 1], 'last', 'tech.engineer.07', 'quarterly'),
  own('tech.engineer.07', asg(TECH_OWN, 0), 'monthly', [2], 'last'), // no check-in for November (or December yet): one of the engineer's to write
  own('tech.engineer.07', asg(TECH_OWN, 1), 'quarterly', [1], 'none', 'quarterly'),
  product(asg(PRODUCT_ASSIGNED, 0), 'quarterly', [2, 1, 0], 'last'),
  product(asg(PRODUCT_ASSIGNED, 1), 'quarterly', [2, 1], 'last'),
  product(asg(PRODUCT_ASSIGNED, 2), 'monthly', [2, 1, 0], 'two', 'product.member.01', 'monthly'), // Product's own default is quarterly: this one keeps monthly
  own('product.member.01', asg(PRODUCT_OWN, 0), 'quarterly', [1], 'none'),
  own('product.member.01', asg(PRODUCT_OWN, 1), 'quarterly', [2, 1], 'last'),
  // the other reports of the same two managers
  tech(asg(OTHER_TECH, 0), 'monthly', [1, 0], 'earlier', 'tech.engineer.01'),
  tech(asg(OTHER_TECH, 1), 'quarterly', [], 'last', 'tech.engineer.01'),
  tech(asg(OTHER_TECH, 1), 'monthly', [1, 0], 'earlier', 'tech.engineer.02'),
  tech(asg(OTHER_TECH, 2), 'quarterly', [1, 0], 'last', 'tech.engineer.02'),
  tech(asg(OTHER_TECH, 0), 'monthly', [1, 0], 'last', 'tech.engineer.03'),
  tech(asg(OTHER_TECH, 2), 'half_yearly', [], 'last', 'tech.engineer.03'),
  tech(asg(OTHER_TECH, 1), 'quarterly', [], 'none', 'tech.engineer.03'),
  tech(asg(OTHER_TECH, 2), 'monthly', [1, 0], 'earlier', 'tech.engineer.04'),
  tech(asg(OTHER_TECH, 0), 'quarterly', [1, 0], 'last', 'tech.engineer.04', 'bimonthly'),
  product(asg(OTHER_PRODUCT, 0), 'quarterly', [1, 0], 'last', 'product.member.02'),
  product(asg(OTHER_PRODUCT, 1), 'monthly', [], 'earlier', 'product.member.02', 'monthly'), // checks in monthly, and November is neither written nor rated
  product(asg(OTHER_PRODUCT, 2), 'quarterly', [1], 'last', 'product.member.03'),
  product(asg(OTHER_PRODUCT, 1), 'quarterly', [1, 0], 'none', 'product.member.03'),
];

/** The departments' default periods (decision P9) and check-in cadences (P12): Tech rates and checks in monthly, Product quarterly. */
export const DEPARTMENT_PERIODS = [
  { dept: 'tech', period: 'monthly', checkin: 'monthly' },
  { dept: 'product', period: 'quarterly', checkin: 'quarterly' },
] as const;

/** The check-in cadence a KPI plan has: its own, else its person's department's (the person's key starts with the department's). */
const checkinOf = (plan: KpiPlan): PilotCheckinKind => plan.checkin ?? DEPARTMENT_PERIODS.find((d) => plan.person.startsWith(`${d.dept}.`))?.checkin ?? 'monthly';

/** A level for a manager's rating of a KPI: mostly On track, some Off track, now and then Not started or Beyond expectations. */
function levelOf(key: string): Level {
  return ([1, 2, 2, 3, 3, 3, 4, 4] as const)[rng(`pilot|level|${key}`).int(0, 7)] as Level;
}

const clamp = (day: DayNumber, A: DayNumber): DayNumber => Math.min(day, A);

/** The period of `kind` before the one that holds `month`. */
function periodBefore(kind: PilotPeriodKind, month: string): string {
  const current = periodOf(periodIdOf(kind, month));
  if (current === null) throw new Error(`seed: no period of ${kind} at ${month}`);
  return periodIdOf(kind, addMonths(current.first, -1));
}

function writeKpis(w: SeedWriter, org: Org): void {
  const A = org.asOf;
  const month = (back: number): string => monthId(A, back);
  const sealedOn = isoDate(A);
  const hr = org.id('people.hr.admin.a');
  for (const { dept, period, checkin } of DEPARTMENT_PERIODS) {
    w.insert('pilot_department_period', { org_unit_id: org.deptId[dept], period, checkin, updated_by: hr, created_at: at(A - 20), updated_at: at(A - 20) }, 'content');
  }
  for (const [n, plan] of KPI_PLANS.entries()) {
    const id = seedId('pilot_kpi', plan.person, plan.text.title);
    const mine = plan.by === plan.person;
    const lastEnded = periodBefore(plan.period, month(0));
    const endedParts = periodOf(lastEnded) as NonNullable<ReturnType<typeof periodOf>>;
    // made at the start of the earliest period it is shown for: the month three back, or the start of the last period that ended
    const madeOn = Math.min(monthStart(A, 2), parseIsoDate(`${endedParts.first}-01`)) + 3;
    w.insert(
      'pilot_kpi',
      {
        id,
        person_id: org.id(plan.person),
        origin: mine ? 'own' : 'assigned',
        created_by: org.id(plan.by),
        title: plan.text.title,
        description_ct: sealedRow('pilot_kpi', 'description_ct', id, 1, plan.text.description, sealedOn),
        state: 'active',
        period: plan.period,
        checkin: checkinOf(plan),
        closed_at: null,
        created_at: at(madeOn, 11, 0),
        updated_at: at(madeOn, 11, 0),
      },
      'content',
    );
    for (const back of plan.notes) {
      const m = month(back);
      const day = clamp(monthStart(A, back) + (back === 0 ? 11 : 24), A);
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
    if (plan.rated === 'none') continue;
    if (plan.rated === 'earlier' && plan.period !== 'monthly') throw new Error(`seed: 'earlier' is for monthly KPIs (${plan.text.title})`);
    const periods =
      plan.period !== 'monthly' ? [lastEnded] : plan.rated === 'earlier' ? [periodBefore('monthly', lastEnded)] : plan.rated === 'two' ? [periodBefore('monthly', lastEnded), lastEnded] : [lastEnded];
    for (const periodId of periods) {
      const parts = periodOf(periodId) as NonNullable<ReturnType<typeof periodOf>>;
      const ratedOn = clamp(monthStart(parseIsoDate(`${addMonths(parts.last, 1)}-01`)) + 5, A);
      const level = levelOf(`${id}|rating|${periodId}`);
      const withComment = rng(`pilot|comment|${id}|${periodId}`).int(0, 4) !== 0;
      w.insert(
        'pilot_kpi_rating',
        {
          kpi_id: id,
          period_id: periodId,
          level,
          comment_ct: withComment ? sealedRow('pilot_kpi_rating', 'comment_ct', `${id}:${periodId}`, 1, ratingText(level, n), sealedOn) : null,
          rated_by: org.id(org.managerOn(plan.person, A) ?? plan.by),
          rated_at: at(ratedOn, 16, 0),
          created_at: at(ratedOn, 16, 0),
          updated_at: at(ratedOn, 16, 0),
        },
        'content',
      );
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Inbox items (P12): a handful for each of the demo's managers and members, read, unread and done, so the inbox is alive. Their dedupe keys are
// the real ones (`rating_due:<manager>:<period>`, `checkin_due:<person>:<month>`, `sf_asked:<request>`), so a run of the reminders does not make
// them a second time. Counts and ids only, as in production. Nothing is dated after the as-of day. `reseeding clears` them: pilot-sql.ts deletes
// the table's rows first, and the run of the reminders makes the real ones again.

interface NotificationPlan {
  readonly person: string;
  readonly kind: 'rating_due' | 'rating_last_call' | 'checkin_due' | 'checkin_last_call' | 'self_feedback_asked';
  /** The period (a rating) or the due month (a check-in) it is about: months back from the as-of day. */
  readonly back?: number;
  readonly count?: number;
  /** Made on this day of the month `madeBack` months back (a reminder; an event is made when its self feedback was asked). */
  readonly madeBack?: number;
  readonly madeDay?: number;
  readonly read: boolean;
  /** Done this many days after it was made (its condition cleared), or not. */
  readonly doneAfterDays?: number;
}

/** The demo's inbox: Tech's manager has an unread rating to do and a last call she answered; Product's has read hers. */
export const NOTIFICATION_PLANS: readonly NotificationPlan[] = [
  { person: 'tech.manager.a', kind: 'rating_due', back: 1, count: 3, madeBack: 0, madeDay: 1, read: false },
  { person: 'tech.manager.a', kind: 'rating_last_call', back: 2, count: 2, madeBack: 1, madeDay: 26, read: true, doneAfterDays: 3 },
  { person: 'product.manager.a', kind: 'rating_due', back: 1, count: 1, madeBack: 0, madeDay: 1, read: true },
  { person: 'product.manager.a', kind: 'rating_last_call', back: 2, count: 1, madeBack: 1, madeDay: 26, read: true, doneAfterDays: 2 },
  { person: 'tech.engineer.07', kind: 'checkin_due', back: 1, count: 1, madeBack: 1, madeDay: 25, read: false },
  { person: 'tech.engineer.07', kind: 'checkin_last_call', back: 2, count: 1, madeBack: 1, madeDay: 25, read: true, doneAfterDays: 2 },
  { person: 'tech.engineer.07', kind: 'self_feedback_asked', read: false },
  { person: 'product.member.02', kind: 'checkin_due', back: 1, count: 1, madeBack: 1, madeDay: 25, read: true },
  { person: 'product.member.01', kind: 'self_feedback_asked', read: true, doneAfterDays: 4 },
  { person: 'tech.engineer.01', kind: 'checkin_due', back: 1, count: 1, madeBack: 1, madeDay: 25, read: false },
  { person: 'tech.engineer.03', kind: 'checkin_due', back: 1, count: 2, madeBack: 1, madeDay: 25, read: true },
];

function writeNotifications(w: SeedWriter, org: Org): void {
  const A = org.asOf;
  const month = (back: number): string => monthId(A, back);
  for (const plan of NOTIFICATION_PLANS) {
    const person = org.id(plan.person);
    const event = plan.kind === 'self_feedback_asked';
    let key: string;
    let subject: string | null = null;
    let madeOn: DayNumber;
    let params: Record<string, string | number> = {};
    let dueOn: string | null = null;
    if (event) {
      // the self feedback the demo already holds for this person: the open request, or the one answered after being asked
      const sf = SELF_FEEDBACK_PLANS.find((p) => p.person === plan.person);
      if (sf === undefined) throw new Error(`seed: no self feedback for ${plan.person}`);
      subject = seedId('pilot_self_feedback', plan.person);
      key = `sf_asked:${subject}`;
      const submittedOn: DayNumber = sf.submittedPrevMonthDay !== undefined ? monthStart(A, 1) + sf.submittedPrevMonthDay - 1 : A - (sf.submittedDaysAgo ?? 0);
      madeOn = sf.open === true ? A - 3 : submittedOn - (sf.asked?.daysBeforeSubmit ?? 0);
    } else {
      const back = plan.back ?? 1;
      const rating = plan.kind.startsWith('rating');
      key = `${plan.kind === 'rating_last_call' ? 'rating_last' : plan.kind === 'checkin_last_call' ? 'checkin_last' : plan.kind}:${person}:${month(back)}`;
      // the deadline: the last day of the month after the one the period or block ends in (the write window)
      dueOn = isoDate(monthStart(A, back - 2) - 1);
      params = rating ? { count: plan.count ?? 1, periodId: month(back) } : { count: plan.count ?? 1, month: month(back) };
      madeOn = monthStart(A, plan.madeBack ?? 0) + (plan.madeDay ?? 1) - 1;
    }
    madeOn = clamp(madeOn, A);
    const madeAt = event ? at(madeOn, 9, 30) : at(madeOn, 9, 0);
    const readAt = plan.read ? at(clamp(madeOn + 1, A), 14, 0) : null;
    const doneAt = plan.doneAfterDays === undefined ? null : at(clamp(madeOn + plan.doneAfterDays, A), 16, 30);
    w.insert(
      'pilot_notification',
      {
        id: seedId('pilot_notification', key),
        person_id: person,
        kind: plan.kind,
        dedupe_key: key,
        subject_id: subject,
        params_json: JSON.stringify(params),
        due_on: dueOn,
        read_at: readAt,
        done_at: doneAt,
        created_at: madeAt,
        updated_at: doneAt ?? readAt ?? madeAt,
      },
      'content',
    );
  }
}

/** The pilot layer: every row of it, in the content tier. `org` is the base seed's. */
export function writePilot(org: Org): SeedWriter {
  const w = new SeedWriter();
  writeKpis(w, org);
  writeSelfFeedback(w, org);
  writeNotifications(w, org);
  writeOrgTree(w, org);
  return w;
}
