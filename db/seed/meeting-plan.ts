// The seed's 1:1 schedule, as plain data: which pairs meet, how often, and on which weekday each meeting falls, from April 2026 to the next two booked.
// One function, so the meetings the seed writes (workspace.ts) and the "1:1s held with reports" target's entries (workspace-showcase.ts) are counted
// from the same list and cannot disagree. Pure: no writer, no I/O. Role labels only.
import type { Org } from './org.ts';
import { seedId } from './ids.ts';
import { type DayNumber, isoDate, isoWeekday, mondayOf, parseIsoDate } from './time.ts';

export type Cadence = 'weekly' | 'fortnightly' | 'monthly';

/** [organizer, participant, how often]: a manager and each of their people, and a few managers and their manager. */
const PAIRS: readonly (readonly [string, string, Cadence])[] = [
  // Tech Manager A holds a 1:1 with each of the eight people who report to him
  ['tech.manager.a', 'tech.engineer.07', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.01', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.02', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.03', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.04', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.05', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.06', 'fortnightly'],
  ['tech.manager.a', 'tech.sysadmin', 'fortnightly'],
  ['tech.manager.b', 'tech.engineer.08', 'weekly'],
  ['tech.manager.c', 'tech.engineer.13', 'fortnightly'],
  ['tech.head', 'tech.manager.a', 'monthly'],
  ['product.manager.a', 'product.member.01', 'fortnightly'],
  ['product.head', 'product.manager.a', 'monthly'],
  ['pod.manager.a', 'pod.a.member.01', 'weekly'],
  ['marketing.content.lead', 'marketing.content.01', 'fortnightly'],
  ['marketing.head', 'marketing.content.lead', 'monthly'],
  ['people.hr.admin.a', 'tech.manager.a', 'monthly'],
  ['people.hr.sponsor', 'people.hr.admin.a', 'weekly'],
  // the leadership member meets each head
  ['leadership.member.a', 'tech.head', 'monthly'],
  ['leadership.member.a', 'product.head', 'monthly'],
  ['leadership.member.a', 'marketing.head', 'monthly'],
  ['leadership.member.a', 'people.hr.sponsor', 'monthly'],
];

/** The pair whose middle meeting was cancelled, and the one with a meeting nobody marked held (it is in the past, so it is listed there). */
const CANCELLED_PAIR = 'tech.head|tech.manager.a';
const MISSED_PAIR = 'tech.manager.c|tech.engineer.13';

/** The first day of the history: the first day of Q2 2026. Every pair has met on a weekday cadence from here to the as-of day. */
export const HISTORY_FROM = '2026-04-01';

/** The weekday on or before `day`: a 1:1 is never on a Saturday or a Sunday. Moving a meeting by whole weeks keeps it on a weekday. */
export const weekdayOnOrBefore = (day: DayNumber): DayNumber => (isoWeekday(day) > 5 ? day - (isoWeekday(day) - 5) : day);
/** The weekday on or after `day`. */
export const weekdayOnOrAfter = (day: DayNumber): DayNumber => (isoWeekday(day) > 5 ? day + (8 - isoWeekday(day)) : day);

export const hashOf = (text: string): number => Number.parseInt(seedId('one-on-one', text).slice(0, 8), 16);

export interface MeetingPair {
  readonly organizer: string;
  readonly participant: string;
  readonly cadence: Cadence;
  /** A lighter pair (a held meeting and the next, monthly) for someone who is not in the listed pairs. */
  readonly light: boolean;
}

/**
 * Everyone with an active manager meets them, so most people of a department have had a 1:1 in the last month and a few have not: the listed pairs
 * above (written in full) and a lighter pair for each other person (a held meeting and the next, monthly), about one in eight left out.
 */
export function allPairs(org: Org): MeetingPair[] {
  const listed = PAIRS.map(([organizer, participant, cadence]) => ({ organizer, participant, cadence, light: false }));
  const met = new Set(PAIRS.map(([, participant]) => participant));
  const more = org.people.flatMap((person) => {
    const manager = person.spec.manager === undefined ? undefined : org.managerOn(person.spec.key, org.asOf);
    if (person.status !== 'active' || manager === undefined || met.has(person.spec.key) || org.get(manager).status !== 'active') return [];
    if (hashOf(person.spec.key) % 8 === 0) return [];
    return [{ organizer: manager, participant: person.spec.key, cadence: 'monthly' as const, light: true }];
  });
  return [...listed, ...more];
}

export type SlotState = 'completed' | 'cancelled' | 'scheduled';

export interface MeetingSlot {
  /** Its place in the pair's series: 0 to 3 are the two just held and the two booked ahead (4 the one nobody marked held); below 0 is the history. */
  readonly n: number;
  readonly day: DayNumber;
  readonly state: SlotState;
}

export interface PairPlan {
  readonly pair: MeetingPair;
  /** The pair's place in `allPairs`, which spreads the weekday, the time and the wording. */
  readonly index: number;
  readonly step: number;
  readonly slots: readonly MeetingSlot[];
}

type Style = 'up' | 'down' | 'flat';

/** How a pair's habit changes over the year: more meetings lately, fewer, or about the same. Others' deltas then differ in sign. */
const styleOf = (pair: MeetingPair): Style => (['up', 'down', 'flat'] as const)[hashOf(`style|${pair.organizer}|${pair.participant}`) % 3] as Style;

/** Pairs whose habit is set by hand, so the people the screens open as show a clear change from last quarter: [organizer|participant, style]. */
const STYLE_OVERRIDES: Readonly<Record<string, Style>> = {
  'tech.manager.a|tech.engineer.07': 'up',
  'tech.manager.a|tech.engineer.01': 'down',
  'tech.manager.a|tech.engineer.02': 'up',
  'tech.manager.a|tech.engineer.03': 'flat',
  'tech.manager.a|tech.engineer.04': 'up',
  'tech.manager.a|tech.engineer.05': 'down',
  'tech.manager.a|tech.engineer.06': 'flat',
  'tech.manager.a|tech.sysadmin': 'down',
};

/** The share (in percent) of a pair's earlier meetings that did not happen, by style and quarter (the current and later quarters count as one). */
const MISSED_PERCENT: Readonly<Record<Style, readonly [q2: number, q3: number, q4: number]>> = {
  up: [55, 30, 5],
  down: [5, 15, 40],
  flat: [20, 20, 20],
};

/** The calendar quarter of a day, as an index: 0 for Q2 2026 and earlier, 1 for Q3, 2 from Q4. */
function quarterSlot(day: DayNumber): 0 | 1 | 2 {
  const iso = isoDate(day);
  return iso < '2026-07-01' ? 0 : iso < '2026-10-01' ? 1 : 2;
}

/**
 * The 1:1s of one pair. The four meetings around the as-of day are as the seed always had them (the last two held, the next two booked). Before them the pair
 * has met at its cadence back to the first day of Q2 2026, always on a weekday, with some of the meetings missed (not held, or cancelled) at a rate that
 * depends on the pair's habit and the quarter, so one pair holds more 1:1s than last quarter and another fewer.
 */
export function planPair(pair: MeetingPair, index: number, A: DayNumber): PairPlan {
  const step = pair.cadence === 'weekly' ? 7 : pair.cadence === 'fortnightly' ? 14 : 28;
  const key = `${pair.organizer}|${pair.participant}`;
  // The latest meeting held was 1 to 3 days ago (a weekly pair) or up to eight (the rest), so every pair has one within the last three weeks and
  // the next, a whole cadence after it, is still ahead; the one after that is booked as well. Weeks apart keep them all on weekdays.
  // A lighter pair meets monthly, so its meetings fall in every week of the month: the latest held is spread over the last 25 days by the pair's own hash (its next,
  // 28 days on, is still ahead), where every monthly pair on the same few days made the weeks' counts rise and fall in fours (a saw-tooth in Insights).
  const back = pair.light ? hashOf(`spread|${key}`) % 25 : (index * 3) % (step === 7 ? 3 : 8);
  const latest = weekdayOnOrBefore(A - 1 - back);
  const slots: MeetingSlot[] = [
    { n: 0, day: latest - step, state: 'completed' },
    { n: 1, day: latest, state: key === CANCELLED_PAIR ? 'cancelled' : 'completed' },
    { n: 2, day: latest + step, state: 'scheduled' },
    { n: 3, day: latest + 2 * step, state: 'scheduled' },
  ];
  const kept = pair.light ? slots.filter((slot) => slot.n === 1 || slot.n === 2) : slots;
  // a meeting in the past that never happened stays "scheduled" in the data; the app lists it under Past, as not held
  if (key === MISSED_PAIR) kept.push({ n: 4, day: latest - Math.floor(step / 2), state: 'scheduled' });
  const style = STYLE_OVERRIDES[key] ?? styleOf(pair);
  const from = parseIsoDate(HISTORY_FROM);
  const history: MeetingSlot[] = [];
  for (let h = 1; ; h++) {
    // a light pair has no meeting at n 0, so its history starts one cadence before the last held
    const day = weekdayOnOrBefore(latest - step * (pair.light ? h : 1 + h));
    if (day < from) break;
    const roll = hashOf(`missed|${key}|${h}`) % 100;
    if (roll < (MISSED_PERCENT[style][quarterSlot(day)] ?? 0)) {
      // about one missed meeting in three was booked and then cancelled; the rest were never booked
      if (hashOf(`cancelled|${key}|${h}`) % 3 === 0) history.push({ n: -h, day, state: 'cancelled' });
      continue;
    }
    history.push({ n: -h, day, state: 'completed' });
  }
  return { pair, index, step, slots: [...history.reverse(), ...kept] };
}

/** Every pair's plan, in the order `allPairs` lists them. */
export function meetingPlans(org: Org): PairPlan[] {
  return allPairs(org).map((pair, index) => planPair(pair, index, org.asOf));
}

/**
 * Meetings held (completed) by `organizer` with each of `participants` in `[from, to]`, by the Friday of the week they fall in (a day of 5 days a week
 * ending the week, capped at the last working day before the as-of day and at `to`): the entries of a target that counts them.
 */
export function heldByWeek(plans: readonly PairPlan[], organizer: string, from: DayNumber, to: DayNumber, A: DayNumber): { day: DayNumber; value: number }[] {
  const cap = weekdayOnOrBefore(A - 1);
  const weeks = new Map<DayNumber, number>();
  for (const plan of plans) {
    if (plan.pair.organizer !== organizer) continue;
    for (const slot of plan.slots) {
      if (slot.state !== 'completed' || slot.day < from || slot.day > to) continue;
      const friday = Math.min(mondayOf(slot.day) + 4, cap, to);
      weeks.set(friday, (weeks.get(friday) ?? 0) + 1);
    }
  }
  return [...weeks.entries()].sort(([a], [b]) => a - b).map(([day, value]) => ({ day, value }));
}
