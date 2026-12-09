// What the targets screens work out from the API's answers: the page's query string, how a value is written for its unit,
// the period presets a new target starts from, the filters and the headline figures. Pure, so it is tested alone.
import { fromThousandths, WS_TARGET_MAX_PERIOD_DAYS, type WsTarget, type WsTargetPace, type WsTargetScope, type WsTargetUnit } from '@pms/contracts/api';
import { daysBetween, formatPeriod, isBusinessDate, istDateOf } from '../../format.ts';
import { TARGETS } from './copy.ts';

export type TargetsView = 'mine' | 'team';
export type TargetsPaceFilter = 'on_track' | 'behind' | 'due';
export type TargetsMode = 'entry' | 'edit';

/** The route's query string. A key that is not set is undefined, so a bookmark carries only what it needs. */
export interface TargetsSearch {
  view?: TargetsView | undefined;
  scope?: WsTargetScope | undefined;
  dept?: string | undefined;
  pace?: TargetsPaceFilter | undefined;
  /** A target's id: its details open in a drawer. */
  target?: string | undefined;
  /** What the drawer shows beyond the details: the entry form or the edit form. */
  do?: TargetsMode | undefined;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

/** Reads whatever the URL holds into the keys above; anything else is dropped. */
export function targetsSearch(search: Record<string, unknown>): TargetsSearch {
  const scope = search.scope === 'past' || search.scope === 'archived' ? search.scope : undefined;
  const target = text(search.target);
  return {
    view: search.view === 'team' ? 'team' : undefined,
    scope,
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

/** What the card and the drawer's tables show for an entry's or an aggregate's value. */
export const formatActual = (target: Pick<WsTarget, 'unit' | 'actualValue'>): string =>
  target.actualValue === null ? TARGETS.card.noEntries : formatValue(target.unit, target.actualValue);

// ---------------------------------------------------------------------------------------------------------------
// Status

export type PaceTone = 'positive' | 'info' | 'warning' | 'neutral';

/** The pace as a chip: its word, its tone and the shape that goes with the word. */
export function paceChip(pace: WsTargetPace | null): { label: string; tone: PaceTone; icon: 'check' | 'dash' | 'triangle' } {
  if (pace === 'ahead') return { label: TARGETS.pace.ahead, tone: 'positive', icon: 'check' };
  if (pace === 'on_pace') return { label: TARGETS.pace.on_pace, tone: 'info', icon: 'dash' };
  if (pace === 'behind') return { label: TARGETS.pace.behind, tone: 'warning', icon: 'triangle' };
  return { label: TARGETS.pace.notStarted, tone: 'neutral', icon: 'dash' };
}

/** The achievement bar's colour: the pace's, or the accent before there is one. */
export const paceBarTone = (pace: WsTargetPace | null): 'positive' | 'accent' | 'warning' => (pace === 'ahead' ? 'positive' : pace === 'behind' ? 'warning' : 'accent');

/**
 * Whether an entry can be added to the target today: it is active and its period has started (the server takes no entry
 * dated after today, so a target for next month has nothing to enter yet). An ended period still takes a late entry.
 */
export const takesEntries = (target: Pick<WsTarget, 'state' | 'periodFrom'>, today: string): boolean => target.state === 'active' && target.periodFrom <= today;

/** Whether the target's period is over: its last day has passed (on the last day itself it still runs). */
export const periodEnded = (target: Pick<WsTarget, 'periodTo'>, today: string): boolean => target.periodTo < today;

/** Whether a target is shown under a filter. */
export function matchesPace(target: Pick<WsTarget, 'pace' | 'entryDue'>, filter: TargetsPaceFilter | undefined): boolean {
  if (filter === undefined) return true;
  if (filter === 'due') return target.entryDue;
  return filter === 'behind' ? target.pace === 'behind' : target.pace === 'ahead' || target.pace === 'on_pace';
}

export interface Headline {
  readonly total: number;
  readonly onTrack: number;
  readonly behind: number;
  readonly due: number;
  /** The mean achievement, each target counted up to 100, and the mean share of its period gone. */
  readonly averageAchievement: number;
  readonly averageElapsed: number;
}

/** The four figures above a list, over the targets as loaded. */
export function headline(targets: readonly WsTarget[]): Headline {
  const total = targets.length;
  const mean = (pick: (target: WsTarget) => number): number => (total === 0 ? 0 : Math.round(targets.reduce((sum, target) => sum + pick(target), 0) / total));
  return {
    total,
    onTrack: targets.filter((target) => matchesPace(target, 'on_track')).length,
    behind: targets.filter((target) => target.pace === 'behind').length,
    due: targets.filter((target) => target.entryDue).length,
    averageAchievement: mean((target) => Math.min(100, target.achievementPercent)),
    averageElapsed: mean((target) => target.elapsedPercent),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Periods

export interface PeriodPreset {
  readonly key: 'month' | 'nextMonth' | 'quarter';
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');
/** The last day of a month, from the milliseconds of its first day: `Date.UTC` with day 0 of the next month. */
const lastDayOf = (year: number, month: number): string => istDateOf(Date.UTC(year, month, 0));

/** This month, next month and this quarter (calendar quarters) around `today`, with the labels a target is named by. */
export function periodPresets(today: string): readonly PeriodPreset[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const monthOf = (key: PeriodPreset['key'], y: number, m: number): PeriodPreset => ({ key, label: formatPeriod(`${y}-${pad(m)}`), from: `${y}-${pad(m)}-01`, to: lastDayOf(y, m) });
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const firstOfQuarter = Math.floor((month - 1) / 3) * 3 + 1;
  const quarter: PeriodPreset = {
    key: 'quarter',
    label: `${formatPeriod(`${year}-${pad(firstOfQuarter)}`).split(' ')[0] ?? ''} to ${formatPeriod(`${year}-${pad(firstOfQuarter + 2)}`)}`,
    from: `${year}-${pad(firstOfQuarter)}-01`,
    to: lastDayOf(year, firstOfQuarter + 2),
  };
  return [monthOf('month', year, month), monthOf('nextMonth', nextYear, nextMonth), quarter];
}

/** Whether `from` to `to` is a period the server accepts: two real dates in order, at most 400 days. */
export function periodIsValid(from: string, to: string): boolean {
  return isBusinessDate(from) && isBusinessDate(to) && to >= from && daysBetween(from, to) + 1 <= WS_TARGET_MAX_PERIOD_DAYS;
}
