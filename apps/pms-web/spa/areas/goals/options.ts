// The choices the goals area's selects offer, built once: the quarters, the statuses, the metrics and the levels, with the
// coercions from a select's key back to the type it stands for. Eager-light: words come from ./copy.ts.
import type { WsOkrContext, WsOkrLevel, WsOkrMetric, WsOkrStatus } from '@pms/contracts/api';
import { GOALS } from './copy.ts';

export interface Option {
  readonly id: string;
  readonly name: string;
}

/** A quarter as a choice: "Q4 2026 (Oct to Dec 2026)". */
const periodOption = (key: string): Option => ({ id: key, name: GOALS.periodChoice(GOALS.period(key), GOALS.periodMonths(key)) });

/** The quarters to offer, with `current` among them even when the context could not be read. */
export const periodOptions = (keys: readonly string[], current: string): Option[] => (keys.includes(current) ? keys : [...keys, current]).map(periodOption);

export const STATUS_OPTIONS: readonly Option[] = [
  { id: 'on_track', name: GOALS.statuses.on_track },
  { id: 'at_risk', name: GOALS.statuses.at_risk },
  { id: 'off_track', name: GOALS.statuses.off_track },
];

/** The status filter: every status, and a first choice for none. */
export const STATUS_FILTER_OPTIONS: readonly Option[] = [{ id: 'all', name: GOALS.filters.allStatuses }, ...STATUS_OPTIONS];

export const METRIC_OPTIONS: readonly Option[] = [
  { id: 'number', name: GOALS.metrics.number },
  { id: 'percent', name: GOALS.metrics.percent },
  { id: 'currency', name: GOALS.metrics.currency },
  { id: 'boolean', name: GOALS.metrics.boolean },
];

export const levelOptions = (levels: readonly WsOkrLevel[]): Option[] => levels.map((id) => ({ id, name: GOALS.levels[id] }));

export const asStatus = (id: string): WsOkrStatus => (id === 'at_risk' || id === 'off_track' ? id : 'on_track');
/** The status filter's key: undefined for "All statuses". */
export const asStatusFilter = (id: string): WsOkrStatus | undefined => (id === 'on_track' || id === 'at_risk' || id === 'off_track' ? id : undefined);
export const asMetric = (id: string): WsOkrMetric => (id === 'percent' || id === 'currency' || id === 'boolean' ? id : 'number');
export const asLevel = (id: string): WsOkrLevel => (id === 'department' || id === 'company' ? id : 'individual');

/** The unit a metric carries beside its numbers: a percent and a currency fix theirs; a number takes what was typed. */
export function unitLabel(metric: WsOkrMetric, typed: string | null): string | undefined {
  if (metric === 'percent') return GOALS.units.percent;
  if (metric === 'currency') return GOALS.units.currency;
  return typed === null || typed === '' ? undefined : typed;
}

/** The unit a key result is saved with: a percent and a currency fix theirs, a yes or no milestone has none. */
export const unitValue = (metric: WsOkrMetric, typed: string): string | null => (metric === 'boolean' ? null : (unitLabel(metric, typed.trim()) ?? null));

/** The quarters a filter offers, from the context, or just the current one when it could not be read. */
export const periodKeys = (context: WsOkrContext | null, current: string): readonly string[] => (context === null ? [current] : context.periods.map((period) => period.key));
