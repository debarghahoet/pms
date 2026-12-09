// The goals page's URL and its small pure helpers: the search keys (every filter, the tab and the two overlays live in
// the query string, so a view can be bookmarked and Back closes an overlay), and how numbers read. Eager, with the
// route, so it stays small.
import { fromThousandths, type WsOkrLevel, type WsOkrMetric, type WsOkrStatus } from '@pms/contracts/api';
import type { GoalsView } from './copy.ts';

export const VIEWS: readonly GoalsView[] = ['mine', 'drafts', 'team', 'department', 'company', 'alignment'];
const STATUSES: readonly WsOkrStatus[] = ['on_track', 'at_risk', 'off_track'];
const LEVELS: readonly WsOkrLevel[] = ['individual', 'department', 'company'];

/** The page's query string. Every key is returned, set or undefined (exactOptionalPropertyTypes). */
export interface GoalsSearch {
  view?: GoalsView | undefined;
  /** A quarter, such as `2026-Q4`; the current one when left out. */
  period?: string | undefined;
  status?: WsOkrStatus | undefined;
  /** The goal open in the drawer. */
  objective?: string | undefined;
  /** The level of a goal being created in the drawer. */
  new?: WsOkrLevel | undefined;
  /** The goal a new one is aligned under. */
  parent?: string | undefined;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

export function goalsSearch(search: Record<string, unknown>): GoalsSearch {
  return {
    view: VIEWS.find((view) => view === search.view),
    period: typeof search.period === 'string' && /^20\d{2}-Q[1-4]$/.test(search.period) ? search.period : undefined,
    status: STATUSES.find((status) => status === search.status),
    objective: text(search.objective),
    new: LEVELS.find((level) => level === search.new),
    parent: text(search.parent),
  };
}

/** A link to the page with `change` applied to `search`; keys set to undefined are dropped. */
export function goalsHref(search: GoalsSearch, change: Partial<GoalsSearch> = {}): string {
  const next = { ...search, ...change };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) if (typeof value === 'string' && value !== '') params.set(key, value);
  const query = params.toString();
  return query === '' ? '/goals' : `/goals?${query}`;
}

const COUNT = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });
const RUPEES = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

/** A plain count or weight in thousandths, in the Indian format: 1500 reads "1.5", 100000000 reads "1,00,000". */
export const formatCount = (thousandths: number): string => COUNT.format(fromThousandths(thousandths));

/** A key result's value (thousandths) the way its metric reads: "1,00,000 invoices", "₹5,00,000", "60%", "Done". */
export function formatValue(metric: WsOkrMetric, unit: string | null, thousandths: number): string {
  const value = fromThousandths(thousandths);
  if (metric === 'boolean') return value >= 1 ? 'Done' : 'Not done';
  if (metric === 'currency') return RUPEES.format(value);
  if (metric === 'percent') return `${COUNT.format(value)}%`;
  return unit === null ? COUNT.format(value) : `${COUNT.format(value)} ${unit}`;
}
