// The insights page's URL and its pure helpers: the search keys (the tab, the department, the sort and the two
// overlays all live in the query string, so a view can be bookmarked and Back closes an overlay), the sorting of the
// people table, the people behind a figure, and the CSV. No I/O, so each is tested alone. Eager with the route.
import { type WsInsightsPerson, WsInsightsQuery } from '@pms/contracts/api';
import { INSIGHTS, type InsightsFigure, type InsightsSort, type InsightsTab } from './copy.ts';

export const TABS: readonly InsightsTab[] = ['overview', 'people'];
export const SORTS: readonly InsightsSort[] = ['name', 'goals', 'updated', 'offTrack', 'atRisk', 'aligned', 'target', 'lastOneOnOne', 'given', 'received', 'review'];
export const FIGURES: readonly InsightsFigure[] = [
  'goals_on_track',
  'goals_at_risk',
  'goals_off_track',
  'goals_stale',
  'goals_unaligned',
  'goals_awaiting_approval',
  'targets_behind',
  'meetings_held',
  'meetings_none',
  'feedback_pending',
  'review_awaiting_self',
  'review_awaiting_manager',
  'review_in_calibration',
  'review_published',
  'review_acknowledged',
];

/** The page's query string. Every key is returned, set or undefined (exactOptionalPropertyTypes). */
export interface InsightsSearch {
  tab?: InsightsTab | undefined;
  /** A department id: the only key that is read again from the server. */
  department?: string | undefined;
  sort?: InsightsSort | undefined;
  dir?: 'asc' | 'desc' | undefined;
  /** The figure whose people are open in the drawer. */
  figure?: InsightsFigure | undefined;
  /** The person whose figures are open in the drawer. */
  person?: string | undefined;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

/** Opening one overlay closes the other: never two deep (rule 19). */
export function insightsSearch(search: Record<string, unknown>): InsightsSearch {
  const figure = FIGURES.find((key) => key === search.figure);
  return {
    tab: TABS.find((tab) => tab === search.tab),
    // an id the API would refuse (a typed or damaged link) is dropped, since a read that can only fail has no way out
    department: WsInsightsQuery.shape.department.safeParse(text(search.department)).data,
    sort: SORTS.find((sort) => sort === search.sort),
    dir: search.dir === 'asc' || search.dir === 'desc' ? search.dir : undefined,
    figure,
    person: figure === undefined ? text(search.person) : undefined,
  };
}

/** A link to the page with `change` applied to `search`; keys set to undefined are dropped. */
export function insightsHref(search: InsightsSearch, change: Partial<InsightsSearch> = {}): string {
  const next = { ...search, ...change };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) if (typeof value === 'string' && value !== '') params.set(key, value);
  const query = params.toString();
  return query === '' ? '/insights' : `/insights?${query}`;
}

// --- sorting ----------------------------------------------------------------------------------------------------------

const STAGE_ORDER = ['awaiting_self', 'awaiting_manager', 'in_calibration', 'published', 'acknowledged'] as const;

/** The value a column sorts by; null sorts last in either direction. */
function sortValue(item: WsInsightsPerson, sort: InsightsSort): number | string | null {
  switch (sort) {
    case 'name':
      return item.person.displayName.toLowerCase();
    case 'goals':
      return item.goals;
    case 'updated':
      return item.goals - item.goalsStale;
    case 'offTrack':
      return item.goalsOffTrack;
    case 'atRisk':
      return item.goalsAtRisk;
    case 'aligned':
      return item.alignedPercent;
    case 'target':
      return item.targetAchievement;
    case 'lastOneOnOne':
      return item.lastOneOnOneOn;
    case 'given':
      return item.feedbackGiven;
    case 'received':
      return item.feedbackReceived;
    case 'review':
      return item.reviewStage === null ? null : STAGE_ORDER.indexOf(item.reviewStage);
  }
}

/** The rows in the order asked for: ties and the empty values keep the name order, so the order is the same every time. */
export function sortItems(items: readonly WsInsightsPerson[], sort: InsightsSort = 'name', dir: 'asc' | 'desc' = 'asc'): WsInsightsPerson[] {
  const sign = dir === 'asc' ? 1 : -1;
  const byName = (a: WsInsightsPerson, b: WsInsightsPerson): number => a.person.displayName.localeCompare(b.person.displayName, 'en-IN') || a.person.id.localeCompare(b.person.id);
  return [...items].sort((a, b) => {
    const x = sortValue(a, sort);
    const y = sortValue(b, sort);
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    if (x === y) return byName(a, b);
    return (x < y ? -1 : 1) * sign;
  });
}

// --- the people behind a figure ---------------------------------------------------------------------------------------

/** How many of a figure's records a person has: 0 means they are not behind it. A review stage counts as 1. */
export function figureCount(item: WsInsightsPerson, figure: InsightsFigure): number {
  switch (figure) {
    case 'goals_on_track':
      return item.goalsOnTrack;
    case 'goals_at_risk':
      return item.goalsAtRisk;
    case 'goals_off_track':
      return item.goalsOffTrack;
    case 'goals_stale':
      return item.goalsStale;
    case 'goals_unaligned':
      return item.goals - item.goalsAligned;
    case 'goals_awaiting_approval':
      return item.goalsAwaitingApproval;
    case 'targets_behind':
      return item.targetsBehind;
    case 'meetings_held':
      return item.oneOnOnesHeld;
    case 'meetings_none':
      return item.oneOnOnesHeld === 0 ? 1 : 0;
    case 'feedback_pending':
      return item.feedbackPending;
    case 'review_awaiting_self':
      return item.reviewStage === 'awaiting_self' ? 1 : 0;
    case 'review_awaiting_manager':
      return item.reviewStage === 'awaiting_manager' ? 1 : 0;
    case 'review_in_calibration':
      return item.reviewStage === 'in_calibration' ? 1 : 0;
    case 'review_published':
      return item.reviewStage === 'published' ? 1 : 0;
    case 'review_acknowledged':
      return item.reviewStage === 'acknowledged' ? 1 : 0;
  }
}

/** The people behind a figure, most records first, then by name. */
export function peopleBehind(items: readonly WsInsightsPerson[], figure: InsightsFigure): { item: WsInsightsPerson; count: number }[] {
  return items
    .map((item) => ({ item, count: figureCount(item, figure) }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.item.person.displayName.localeCompare(b.item.person.displayName, 'en-IN') || a.item.person.id.localeCompare(b.item.person.id));
}

/** Everyone's pending feedback answers added up. */
export const pendingFeedback = (items: readonly WsInsightsPerson[]): number => items.reduce((total, item) => total + item.feedbackPending, 0);

// --- the CSV ----------------------------------------------------------------------------------------------------------

/** The byte order mark. */
const BOM = String.fromCodePoint(0xfeff);

/** One cell: quoted when it holds a separator, a quote or a line break; a cell that would run as a formula starts with an apostrophe. */
export function csvCell(value: string | number | null): string {
  if (value === null) return '';
  let cell = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`;
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

/** The table as a CSV: every figure of every person, in the order given, with a byte order mark so a spreadsheet reads it as UTF-8. */
export function insightsCsv(items: readonly WsInsightsPerson[]): string {
  const lines = items.map((item) =>
    [
      item.person.displayName,
      item.person.designation,
      item.person.department?.name ?? null,
      item.goals,
      item.goals - item.goalsStale,
      item.goalsOffTrack,
      item.goalsAtRisk,
      item.alignedPercent,
      item.targets,
      item.targetsBehind,
      item.targetAchievement,
      item.oneOnOnesHeld,
      item.lastOneOnOneOn,
      item.feedbackGiven,
      item.feedbackReceived,
      item.reviewStage === null ? null : INSIGHTS.reviews.stageShort[item.reviewStage],
    ]
      .map(csvCell)
      .join(','),
  );
  return `${BOM}${[INSIGHTS.csv.header.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`;
}
