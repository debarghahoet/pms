// The KPI pages' addresses and the small readings of a KPI the tables and the drawers share. Eager (area.ts imports it): no component.
import { istDateOf } from '../../format.ts';
import { checkinBlockLabel, checkinBlockOf, checkinOwed, checkinsOwed, type PilotKpi, type PilotKpiMonthNote, type PilotKpiRating, type PilotKpiView, periodOf } from '@pms/contracts/api';

/** What a KPI page's query string may hold: the KPI open in its drawer, the KPI being edited, and the add (or assign) drawer. */
export interface KpisSearch {
  kpi?: string | undefined;
  edit?: string | undefined;
  add?: '1' | undefined;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value.slice(0, 64) : undefined);

export function kpisSearch(search: Record<string, unknown>): KpisSearch {
  return { kpi: text(search.kpi), edit: text(search.edit), add: search.add === '1' || search.add === 1 ? '1' : undefined };
}

/** The note of a KPI for a month, or none. */
export const noteOf = (kpi: Pick<PilotKpi, 'notes'>, month: string): PilotKpiMonthNote | undefined => kpi.notes.find((n) => n.month === month);

/** The rating of a KPI for a period, or none. */
export const ratingOf = (kpi: Pick<PilotKpi, 'ratings'>, periodId: string): PilotKpiRating | undefined => kpi.ratings.find((r) => r.periodId === periodId);

/** Every KPI of a view, assigned first. */
export const allKpis = (view: Pick<PilotKpiView, 'assigned' | 'own'>): PilotKpi[] => [...view.assigned, ...view.own];

/** The months of the window that may still be noted for this KPI: the current, and the previous when the KPI was made by then. */
export function writableMonths(kpi: Pick<PilotKpi, 'state' | 'createdAt'>, window: PilotKpiView['window']): string[] {
  if (kpi.state === 'closed') return [];
  // by the IST date of its making
  const made = istDateOf(kpi.createdAt).slice(0, 7);
  return [window.current, window.previous].filter((month) => month >= made);
}

/**
 * The line of a KPI for the table: what the manager's latest rating says, or whether one is due. The latest rating by period, then
 * whether a rating window is open.
 */
export function latestRating(kpi: Pick<PilotKpi, 'ratings' | 'ratingOpen'>): { rating: PilotKpiRating | undefined; dueFor: string | undefined } {
  const rating = kpi.ratings[0];
  // the most recent open period with no rating yet: what the manager is to rate now
  const dueFor = [...kpi.ratingOpen].reverse().find((id) => ratingOf(kpi, id) === undefined);
  return { rating, dueFor };
}

/** The last month of a period id: where its rating sits in a month-by-month history. */
export const lastMonthOf = (periodId: string): string => periodOf(periodId)?.last ?? periodId;

/** What a KPI's cadence change may carry: the month the current cadence applies from (`checkinFrom`, YYYY-MM; null or missing = since the KPI was made). Optional, so this reads before the API sends it. */
type KpiSince = Pick<PilotKpi, 'createdAt'> & { checkinFrom?: string | null | undefined };

/**
 * The month from which a check-in can be owed: the month the KPI was made in (by the IST date of its making) or the month its cadence was
 * last changed, whichever is later. No check-in is owed for a block that ended before it.
 */
const madeMonth = (kpi: KpiSince): string => {
  const made = istDateOf(kpi.createdAt).slice(0, 7);
  return kpi.checkinFrom !== undefined && kpi.checkinFrom !== null && kpi.checkinFrom > made ? kpi.checkinFrom : made;
};

/** Where a check-in stands: `toWrite` (a block is due and unwritten), `written` (every due block, or this block, has one), `notDue` (nothing is asked for now). */
export type CheckinState = 'toWrite' | 'written' | 'notDue';

/**
 * The state of the block that holds `month` for a KPI, on `today`. "To write" only when the one owed rule (`checkinsOwed`) says that block is owed;
 * a check-in written in any month of the block, even before its due month, makes it written.
 */
export function blockState(kpi: Pick<PilotKpi, 'checkin' | 'notes'> & KpiSince, month: string, today: string): CheckinState {
  const block = checkinBlockOf(kpi.checkin, month);
  const written = kpi.notes.map((n) => n.month);
  if (checkinsOwed(kpi.checkin, today, written, madeMonth(kpi)).some((owed) => owed.block.first === block.first)) return 'toWrite';
  return written.some((m) => m >= block.first && m <= block.last) ? 'written' : 'notDue';
}

/** The table's check-in cell for an active KPI: to write when any block is owed; written when one was due and none is owed, or this month's block has one. */
export function checkinState(kpi: Pick<PilotKpi, 'checkin' | 'notes'> & KpiSince, view: Pick<PilotKpiView, 'window' | 'today'>): CheckinState {
  const written = kpi.notes.map((n) => n.month);
  const since = madeMonth(kpi);
  if (checkinsOwed(kpi.checkin, view.today, written, since).length > 0) return 'toWrite';
  if (checkinsOwed(kpi.checkin, view.today, [], since).length > 0) return 'written';
  return blockState(kpi, view.window.current, view.today);
}

/**
 * The month the person's drawer opens on: the one that holds the check-in the owed rule asks for. The oldest block owed, on its due month (the
 * month its check-in is asked in); with nothing owed, the month of the current block that already holds a check-in (so "Written" sits above
 * the words); otherwise the current month. Only a month the drawer can write (`months`) is chosen.
 */
export function startMonth(kpi: Pick<PilotKpi, 'checkin' | 'notes'> & KpiSince, view: Pick<PilotKpiView, 'window' | 'today'>, months: readonly string[]): string {
  const written = kpi.notes.map((n) => n.month);
  const owed = checkinOwed(kpi.checkin, view.today, written, madeMonth(kpi));
  if (owed !== null) {
    const inBlock = (m: string): boolean => m >= owed.block.first && m <= owed.block.last;
    const month = months.includes(owed.dueMonth) ? owed.dueMonth : months.find(inBlock);
    if (month !== undefined) return month;
  } else {
    const block = checkinBlockOf(kpi.checkin, view.window.current);
    const month = months.find((m) => m >= block.first && m <= block.last && written.includes(m));
    if (month !== undefined) return month;
  }
  return view.window.current;
}

/**
 * The person's check-in that the manager rates against: the latest one written in any month of the block that holds the period's last month
 * (a check-in counts for its whole block), and the block's words for its heading ("November 2026", "Oct–Dec 2026").
 */
export function checkinForRating(kpi: Pick<PilotKpi, 'checkin' | 'notes'>, periodId: string): { note: PilotKpiMonthNote | undefined; label: string } {
  const month = lastMonthOf(periodId);
  const block = checkinBlockOf(kpi.checkin, month);
  const note = kpi.notes.filter((n) => n.month >= block.first && n.month <= block.last).sort((a, b) => (a.month < b.month ? 1 : -1))[0];
  return { note, label: checkinBlockLabel(kpi.checkin, month) };
}
