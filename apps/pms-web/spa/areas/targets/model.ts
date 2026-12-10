// What the targets screens share, worked out from the API's answers: the page's query string, how a value, a period and a
// status are written, what a target takes today, and who sees what. The list's own logic is in ./list/listModel.ts and the
// form's periods in ./forms/periods.ts. Pure, so it is tested alone.
import { fromThousandths, type WsTarget, type WsTargetPace, type WsTargetScope, type WsTargetUnit } from '@pms/contracts/api';
import { formatDate } from '../../format.ts';
import { TARGETS } from './copy.ts';

export type TargetsView = 'mine' | 'team';
export type TargetsPaceFilter = 'on_track' | 'behind' | 'due';
export type TargetsMode = 'entry' | 'edit';

/** The route's query string. A key that is not set is undefined, so a bookmark carries only what it needs. */
export interface TargetsSearch {
  view?: TargetsView | undefined;
  /** `archived` shows the targets that were archived; left out, the live ones. */
  scope?: WsTargetScope | undefined;
  /** The quarter the list shows, `2026-Q4`; left out, the one under way now. */
  period?: string | undefined;
  dept?: string | undefined;
  pace?: TargetsPaceFilter | undefined;
  /** A target's id: its details open in a drawer. */
  target?: string | undefined;
  /** What the drawer shows beyond the details: the entry form or the edit form. */
  do?: TargetsMode | undefined;
}

/** A quarter's key: the year and the quarter, `2026-Q4`. */
const QUARTER = /^\d{4}-Q[1-4]$/;

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

/** Reads whatever the URL holds into the keys above; anything else is dropped. */
export function targetsSearch(search: Record<string, unknown>): TargetsSearch {
  const scope = search.scope === 'archived' ? search.scope : undefined;
  const target = text(search.target);
  return {
    view: search.view === 'team' ? 'team' : undefined,
    scope,
    period: typeof search.period === 'string' && QUARTER.test(search.period) ? search.period : undefined,
    dept: text(search.dept),
    pace: search.pace === 'on_track' || search.pace === 'behind' || search.pace === 'due' ? search.pace : undefined,
    target,
    do: target !== undefined && (search.do === 'entry' || search.do === 'edit') ? search.do : undefined,
  };
}

/** The address of the page with some keys changed: `undefined` removes one. */
export function targetsHref(search: TargetsSearch, change: Partial<TargetsSearch> = {}): string {
  const next: TargetsSearch = { ...search, ...change };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) if (value !== undefined) params.set(key, value);
  const query = params.toString();
  return query === '' ? '/targets' : `/targets?${query}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Values

const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** A value in thousandths written for its unit, en-IN: 125000 rupees is "₹1,25,000", 42.5 percent is "42.5%". */
export function formatValue(unit: WsTargetUnit, thousandths: number): string {
  const value = fromThousandths(thousandths);
  if (unit === 'currency') return rupees.format(value);
  return unit === 'percent' ? `${number.format(value)}%` : number.format(value);
}

/** A whole percent. */
export const formatPercent = (percent: number): string => `${number.format(percent)}%`;

/** "December 2026 · Tue 1 Dec to Thu 31 Dec": the period's name and its first and last day. */
export const periodWords = (target: Pick<WsTarget, 'periodLabel' | 'periodFrom' | 'periodTo'>): string =>
  TARGETS.card.period(target.periodLabel, formatDate(target.periodFrom, { dense: true }), formatDate(target.periodTo, { dense: true }));

/** "of 1,000": the target the actual figure is read against. */
export const targetWords = (target: Pick<WsTarget, 'unit' | 'targetValue'>): string => TARGETS.card.of(formatValue(target.unit, target.targetValue));

/** What the card and the drawer's tables show for an entry's or an aggregate's value. */
export const formatActual = (target: Pick<WsTarget, 'unit' | 'actualValue'>): string =>
  target.actualValue === null ? TARGETS.card.noEntries : formatValue(target.unit, target.actualValue);

// ---------------------------------------------------------------------------------------------------------------
// Status

/** The pace as a chip: its word and the state it is (`not_started` before there is one). Its colour and shape are the state map's. */
export function paceChip(pace: WsTargetPace | null): { label: string; state: WsTargetPace | 'not_started' } {
  return pace === null ? { label: TARGETS.pace.notStarted, state: 'not_started' } : { label: TARGETS.pace[pace], state: pace };
}

/** The achievement bar's colour, the family of the pace chip beside it (green for Ahead and On pace, amber for Behind), or the accent before there is a pace. */
export const paceBarTone = (pace: WsTargetPace | null): 'positive' | 'accent' | 'warning' => (pace === 'ahead' || pace === 'on_pace' ? 'positive' : pace === 'behind' ? 'warning' : 'accent');

/**
 * Whether an entry can be added to the target today: it is active and its period has started (the server takes no entry
 * dated after today, so a target for next month has nothing to enter yet). An ended period still takes a late entry.
 */
export const takesEntries = (target: Pick<WsTarget, 'state' | 'periodFrom'>, today: string): boolean => target.state === 'active' && target.periodFrom <= today;

/** Whether the target's period is over: its last day has passed (on the last day itself it still runs). */
export const periodEnded = (target: Pick<WsTarget, 'periodTo'>, today: string): boolean => target.periodTo < today;

/** What a target's drawer shows: the details, or the entry form or the edit form the URL asks for. */
export type DrawerView = TargetsMode | 'details';

/**
 * A form only when the person may use it on this target, the details otherwise: the drawer's title, description and buttons
 * follow what is shown, never the URL alone.
 */
export function drawerView(mode: TargetsMode | undefined, can: { readonly enter: boolean; readonly edit: boolean }): DrawerView {
  if (mode === 'entry' && can.enter) return 'entry';
  if (mode === 'edit' && can.edit) return 'edit';
  return 'details';
}

// ---------------------------------------------------------------------------------------------------------------
// What the page offers whom

export interface TargetsAccess {
  /** The person holds the admin role: the department filter and every team's targets. */
  readonly admin: boolean;
  /** The person manages someone, or is an admin: the team view. */
  readonly manager: boolean;
}

/** Who sees the team view, from the session's capabilities (`workspace.manager`, `workspace.admin`). */
export function targetsAccess(capabilities: readonly string[]): TargetsAccess {
  const admin = capabilities.includes('workspace.admin');
  return { admin, manager: admin || capabilities.includes('workspace.manager') };
}

// ---------------------------------------------------------------------------------------------------------------
// The quarter the list shows

/** The quarter a day is in, as its key (`2026-12-10` is `2026-Q4`). */
export const quarterOf = (date: string): string => `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;

/** The first and last day of a quarter. */
export function quarterBounds(key: string): { readonly from: string; readonly to: string } {
  const year = key.slice(0, 4);
  const q = Number(key.slice(6));
  const first = (q - 1) * 3 + 1;
  const last = first + 2;
  const lastDay = last === 3 || last === 12 ? '31' : '30';
  const month = (n: number): string => String(n).padStart(2, '0');
  return { from: `${year}-${month(first)}-01`, to: `${year}-${month(last)}-${lastDay}` };
}

/** "Q4 2026". */
export const quarterLabel = (key: string): string => `Q${key.slice(6)} ${key.slice(0, 4)}`;

/** The quarters the picker offers, oldest first: `back` before the one `today` is in, and `ahead` after it. */
export function quarterWindow(today: string, back = 11, ahead = 4): readonly string[] {
  const year = Number(today.slice(0, 4));
  const index = year * 4 + Number(quarterOf(today).slice(6)) - 1;
  return Array.from({ length: back + ahead + 1 }, (_, n) => {
    const i = index - back + n;
    return `${Math.floor(i / 4)}-Q${(i % 4) + 1}`;
  });
}

/** Whether a target's period shares a day with the quarter. */
export const overlapsQuarter = (target: Pick<WsTarget, 'periodFrom' | 'periodTo'>, key: string): boolean => {
  const { from, to } = quarterBounds(key);
  return target.periodFrom <= to && target.periodTo >= from;
};

/** Whether a target's period is exactly the quarter, so the toolbar's picker already says it. */
export const isQuarter = (target: Pick<WsTarget, 'periodFrom' | 'periodTo'>, key: string): boolean => {
  const { from, to } = quarterBounds(key);
  return target.periodFrom === from && target.periodTo === to;
};
