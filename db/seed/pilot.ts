// The pilot's demo layer (pilot branch only; docs/dev/pilot.md): KPIs with their monthly notes and period ratings, and self feedback, for
// the synthetic people the base seed already has, with dates counted back from the as-of day (nothing is dated after it). It is written
// on top of the base seed and applied after it, from its own file (`db/tools/seed.mjs --pilot` writes seed-pilot.sql); the base seed is
// unchanged. Every free text is sealed (`_ct`), so every row of the layer is in the content tier. Synthetic and deterministic: ids come
// from seedId, text from pilot-text.ts, levels from a fixed plan. Role labels only.
import { seedId } from './ids.ts';
import type { Org } from './org.ts';
import { NOTE_BY_LEVEL, RATING_BY_LEVEL, SELF_FEEDBACK_TEXT } from './pilot-text.ts';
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

/** An instant at 10:00 IST on `day`, never after the as-of day's own 10:00. */
export const at = (day: DayNumber, hh = 10, mm = 0): string => ist(day, hh, mm);

/** A text of `pool` chosen by `n`, so the same plan gives the same words. */
export const choose = <T>(pool: readonly T[], n: number): T => pool[((n % pool.length) + pool.length) % pool.length] as T;

export function noteText(level: Level, n: number): string {
  return choose(NOTE_BY_LEVEL[level], n);
}
export function ratingText(level: Level, n: number): string {
  return choose(RATING_BY_LEVEL[level], n);
}

type Kind = keyof Pick<typeof SELF_FEEDBACK_TEXT, 'tech' | 'product' | 'other'>;

interface SelfFeedbackPlan {
  readonly person: string;
  readonly kind: Kind;
  readonly level: Level;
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
  { person: 'tech.engineer.07', kind: 'tech', level: 3, open: true, asked: { by: 'tech.manager.a', daysBeforeSubmit: 0 } },
  { person: 'product.member.01', kind: 'product', level: 3, submittedPrevMonthDay: 18, asked: { by: 'product.manager.a', daysBeforeSubmit: 4 }, replied: { by: 'product.manager.a', daysAfter: 2 } },
  { person: 'tech.engineer.03', kind: 'other', level: 2, submittedDaysAgo: 9 },
];

function writeSelfFeedback(w: SeedWriter, org: Org): void {
  const A = org.asOf;
  for (const plan of SELF_FEEDBACK_PLANS) {
    const id = seedId('pilot_self_feedback', plan.person);
    const text = SELF_FEEDBACK_TEXT[plan.kind];
    const open = plan.open === true;
    const submittedOn: DayNumber = plan.submittedPrevMonthDay !== undefined ? monthStart(A, 1) + plan.submittedPrevMonthDay - 1 : A - (plan.submittedDaysAgo ?? 0);
    const askedOn: DayNumber = open ? A - 3 : submittedOn - (plan.asked?.daysBeforeSubmit ?? 0);
    const requested = plan.asked !== undefined;
    const business = isoDate(open ? askedOn : submittedOn);
    const row: Record<string, string | number | null | ReturnType<typeof sealedRow>> = {
      id,
      person_id: org.id(plan.person),
      requested_by: requested ? org.id(plan.asked?.by ?? '') : null,
      request_note_ct: requested ? sealedRow('pilot_self_feedback', 'request_note_ct', id, 1, SELF_FEEDBACK_TEXT.requestNote, isoDate(askedOn)) : null,
      requested_at: requested ? at(askedOn, 9, 30) : null,
      state: open ? 'requested' : 'submitted',
      answers_ct: open ? null : sealedRow('pilot_self_feedback', 'answers_ct', id, 1, JSON.stringify({ wentWell: text.wentWell, hard: text.hard, grow: text.grow }), business),
      self_level: open ? null : plan.level,
      submitted_at: open ? null : at(submittedOn, 15, 0),
      reply_ct: null,
      replied_by: null,
      replied_at: null,
      created_at: open ? at(askedOn, 9, 30) : requested ? at(askedOn, 9, 30) : at(submittedOn, 15, 0),
      updated_at: open ? at(askedOn, 9, 30) : at(submittedOn, 15, 0),
    };
    if (plan.replied !== undefined) {
      const repliedOn = submittedOn + plan.replied.daysAfter;
      row.reply_ct = sealedRow('pilot_self_feedback', 'reply_ct', id, 1, SELF_FEEDBACK_TEXT.reply, isoDate(repliedOn));
      row.replied_by = org.id(plan.replied.by);
      row.replied_at = at(repliedOn, 11, 0);
      row.updated_at = at(repliedOn, 11, 0);
    }
    w.insert('pilot_self_feedback', row, 'content');
  }
}

/** The pilot layer: every row of it, in the content tier. `org` is the base seed's. */
export function writePilot(org: Org): SeedWriter {
  const w = new SeedWriter();
  writeSelfFeedback(w, org);
  return w;
}
