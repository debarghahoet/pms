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
