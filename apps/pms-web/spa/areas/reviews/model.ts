// What the reviews screens work out from the API's answers: the page's query string, which tabs a person has, the dates a
// new cycle starts from, and small helpers for grades and due dates. Pure, so it is tested alone.
import { type WsGrade, type WsReviewCycleBrief, type WsReviewGradeTier, type WsReviewMineItem, type WsReviewState, type WsReviewTeam, type WsReviewTeamItem, wsReviewGradeTier } from '@pms/contracts/api';
import { daysBetween } from '../../format.ts';
import { REVIEWS } from './copy.ts';

/** The most characters one answer of a self review may hold (the contract's `WsAnswer.text`). */
export const ANSWER_MAX = 4000;

export type ReviewsTab = 'mine' | 'team' | 'cycles' | 'calibration' | 'grades';
const TABS: readonly ReviewsTab[] = ['mine', 'team', 'cycles', 'calibration', 'grades'];

/** The route's query string. A key that is not set is undefined, so a bookmark carries only what it needs. */
export interface ReviewsSearch {
  tab?: ReviewsTab | undefined;
  /** The cycle the team and calibration tabs show. */
  cycle?: string | undefined;
  /** Team: only the assessments still to write. Calibration: only those without a final grade. */
  show?: 'todo' | undefined;
  /** A cycle's id: its details open in a drawer on the Cycles tab. */
  detail?: string | undefined;
  /** A review's id: its calibration opens in a drawer on the Calibration tab. */
  person?: string | undefined;
  /** A grid cell, `band-potential` (`high-medium`): the people in it open in a drawer on the Calibration tab. */
  cell?: string | undefined;
  /** A grade's place in the scale (its key, or `new-1` for one not saved yet): its drawer opens on the Grade scale tab. */
  grade?: string | undefined;
  /** `1` opens the new-cycle drawer. */
  new?: '1' | undefined;
}

/** A value the URL holds as text. The router reads a bare number back as a number, so that is accepted too. */
const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : typeof value === 'number' ? String(value) : undefined);

export function reviewsSearch(search: Record<string, unknown>): ReviewsSearch {
  return {
    tab: TABS.find((tab) => tab === search.tab),
    cycle: text(search.cycle),
    show: search.show === 'todo' ? 'todo' : undefined,
    detail: text(search.detail),
    person: text(search.person),
    cell: /^(high|medium|low)-(high|medium|low)$/.test(text(search.cell) ?? '') ? text(search.cell) : undefined,
    grade: text(search.grade),
    new: text(search.new) === '1' ? '1' : undefined,
  };
}

/** The address of the page with some keys changed: `undefined` removes one. */
export function reviewsHref(search: ReviewsSearch, change: Partial<ReviewsSearch> = {}): string {
  const next: ReviewsSearch = { ...search, ...change };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) if (value !== undefined && !(key === 'tab' && value === 'mine')) params.set(key, value);
  const query = params.toString();
  return query === '' ? '/reviews' : `/reviews?${query}`;
}

/** A review's own page. */
export const reviewHref = (id: string): string => `/reviews/${id}`;

/** The tabs a person has: their own reviews; their team's for a manager or an admin; the rest for an admin. */
export function tabsFor(capabilities: readonly string[]): readonly ReviewsTab[] {
  const admin = capabilities.includes('workspace.admin');
  const manager = admin || capabilities.includes('workspace.manager');
  return TABS.filter((tab) => tab === 'mine' || (tab === 'team' && manager) || admin);
}

/** The tab the URL asks for, or the first the person has. */
export function currentTab(search: ReviewsSearch, tabs: readonly ReviewsTab[]): ReviewsTab {
  return tabs.find((tab) => tab === search.tab) ?? 'mine';
}

// --- dates ----------------------------------------------------------------------------------------------------------------

/** Days since 1970-01-01 of a civil date, and back: the proleptic Gregorian calendar, no `Date` (LL-05). */
function toDays(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146_097 + doe - 719_468;
}

function fromDays(days: number): string {
  const z = days + 719_468;
  const era = Math.floor(z / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** `date` (YYYY-MM-DD) moved by `days`. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return fromDays(toDays(year ?? 1970, month ?? 1, day ?? 1) + days);
}

export interface CycleDefaults {
  readonly name: string;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly selfDueOn: string;
  readonly managerDueOn: string;
}

/** What a new cycle starts from: the half-year `today` is in, due two and four weeks from today. */
export function cycleDefaults(today: string): CycleDefaults {
  const year = today.slice(0, 4);
  const first = today.slice(5, 7) <= '06';
  return {
    name: REVIEWS.cycles.new.defaultName(first, year),
    periodFrom: `${year}-${first ? '01-01' : '07-01'}`,
    periodTo: `${year}-${first ? '06-30' : '12-31'}`,
    selfDueOn: addDays(today, 14),
    managerDueOn: addDays(today, 28),
  };
}

/**
 * An assessment still to write: a direct report's review with no assessment yet, once the cycle is past the self reviews (before that the table says
 * "Not open yet"). It does not ask whether the manager can still write it: one that was not written in time is counted, as the table's "Not written".
 */
export const awaitsAssessment = (item: Pick<WsReviewTeamItem, 'direct' | 'managerSubmitted'>, state: WsReviewState): boolean =>
  item.direct && !item.managerSubmitted && state !== 'draft' && state !== 'self_review';

export const isOverdue = (due: string | null, today: string): boolean => due !== null && due < today;

/** The due date of a team review in a cycle's stage, and whether its step is done: the self review's while it is open, the assessment's after. */
export function stepDue(item: Pick<WsReviewTeamItem, 'selfDueOn' | 'managerDueOn' | 'selfSubmitted' | 'managerSubmitted'>, state: WsReviewState): { due: string | null; done: boolean } {
  return state === 'self_review' ? { due: item.selfDueOn, done: item.selfSubmitted } : { due: item.managerDueOn, done: item.managerSubmitted };
}

/**
 * Whether the rows of a team table all share one due date, which is then said once (above the table), not in every row (ui-standards 5.4).
 * Read from every person of the cycle, never from the rows of a page or of a filter, so the column does not come and go as the page turns.
 * `due` is that date (null when none of them has one); `done` is whether every step is done; with different dates `shared` is false.
 */
export function sharedDue(items: readonly Pick<WsReviewTeamItem, 'selfDueOn' | 'managerDueOn' | 'selfSubmitted' | 'managerSubmitted'>[], state: WsReviewState): { shared: boolean; due: string | null; done: boolean } {
  const steps = items.map((item) => stepDue(item, state));
  const first = steps[0]?.due ?? null;
  return { shared: steps.every((step) => step.due === first), due: first, done: steps.every((step) => step.done) };
}

/** Whether the date everyone shares has gone by with a step of it still not done: what makes a count under it overdue, in the danger tone, as the same fact is elsewhere (ui-standards, Status colour). */
export function sharedOverdue(items: readonly Pick<WsReviewTeamItem, 'selfDueOn' | 'managerDueOn' | 'selfSubmitted' | 'managerSubmitted'>[], state: WsReviewState, today: string): boolean {
  const { shared, due, done } = sharedDue(items, state);
  return shared && due !== null && !done && isOverdue(due, today);
}
export const daysLeft = (due: string, today: string): number => daysBetween(today, due);

// --- grades ----------------------------------------------------------------------------------------------------------------

/** A grade's place in the scale, for its colour: the top two, the middle, the one above the last, and the last (`grade` in the state map). */
export type GradeTier = WsReviewGradeTier;
export const tierOf = (scale: readonly WsGrade[], key: string | null): GradeTier | null => wsReviewGradeTier(scale, key);
export const labelOf = (scale: readonly WsGrade[], key: string | null): string | null => scale.find((grade) => grade.key === key)?.label ?? key;

/** The cycle's stage as the number of steps done: draft 0 to closed 5, for a progress bar. */
const ORDER: readonly WsReviewState[] = ['draft', 'self_review', 'manager_review', 'calibration', 'published', 'closed'];
export const stageIndex = (state: WsReviewState): number => ORDER.indexOf(state);

/** The state an admin moves a cycle to next, or null when it is closed. */
export const nextState = (state: WsReviewState): WsReviewState | null => ORDER[stageIndex(state) + 1] ?? null;

/** Pick the cycle a tab shows: the one asked for, else one in `prefer`, else the newest started, else the newest. */
export function pickCycle<T extends Pick<WsReviewCycleBrief, 'id' | 'state'>>(cycles: readonly T[], asked: string | undefined, prefer: readonly WsReviewState[]): T | null {
  return cycles.find((c) => c.id === asked) ?? cycles.find((c) => prefer.includes(c.state)) ?? cycles.find((c) => c.state !== 'draft') ?? cycles[0] ?? null;
}

/** How many characters a person counts in `text`: a character outside the basic plane is one, as the contract's limits count it. */
export const charLength = (text: string): number => [...text].length;

/** A whole percent of `part` in `total`, 0 with none. */
export const percentOf = (part: number, total: number): number => (total === 0 ? 0 : Math.round((part * 100) / total));

/**
 * The people each expected share stands for, as whole people that add up to the people there are (largest remainder): the shares of
 * 100 % of 37 people are never 38 when added. A grade without a share stays null. Shares that do not add to 100 are scaled to what they add to.
 */
export function expectedPeople(shares: readonly (number | null)[], total: number): (number | null)[] {
  const sum = shares.reduce<number>((all, share) => all + (share ?? 0), 0);
  if (sum <= 0 || total <= 0) return shares.map((share) => (share === null ? null : 0));
  const target = Math.round((total * Math.min(sum, 100)) / 100);
  const exact = shares.map((share) => (share === null ? 0 : (share * total) / 100));
  const counts = exact.map((value) => Math.floor(value));
  let left = target - counts.reduce((all, count) => all + count, 0);
  const order = exact.map((value, index) => ({ index, rest: value - Math.floor(value) })).filter(({ index }) => shares[index] !== null).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    counts[index] = (counts[index] ?? 0) + 1;
    left -= 1;
  }
  return shares.map((share, index) => (share === null ? null : (counts[index] ?? 0)));
}

/**
 * A grade's one short name: the name without a closing "expectations" ("Meets expectations" is "Meets", "Partially meets expectations"
 * is "Partially meets", "Needs improvement" and "Outstanding" are whole). Never a first word on its own.
 */
export const shortGrade = (label: string): string => label.replace(/\s+expectations$/i, '').trim() || label;

/** A grade key for a label that has none yet: lower case letters, digits and underscores, starting with a letter, 40 at most, not in `taken`. */
export function keyFor(label: string, taken: ReadonlySet<string>): string {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^[^a-z]+/, '').slice(0, 36) || 'grade';
  let key = base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}_${n}`;
  return key;
}

/**
 * The line under the figure of assessments a manager has left to write, true at every stage of the cycle the team read chose: it says
 * why the figure is what it is, rather than guessing that no cycle is running.
 */
export function teamTileNote(team: Pick<WsReviewTeam, 'cycle'> | null): string {
  if (team === null) return REVIEWS.mine.tiles.teamFailed;
  if (team.cycle === null) return REVIEWS.mine.tiles.teamNoReviews;
  switch (team.cycle.state) {
    case 'draft':
    case 'self_review':
      return REVIEWS.mine.tiles.teamWaitsSelf;
    case 'manager_review':
      return '';
    default:
      return REVIEWS.mine.tiles.teamClosed;
  }
}

/** Why a person's "Self review due" figure has no date: no review, a date not set, a self review already in, or a stage that is past it. */
export function selfDueNote(current: Pick<WsReviewMineItem, 'next' | 'selfSubmittedAt' | 'cycle'> | undefined): string {
  const T = REVIEWS.mine.tiles;
  if (current === undefined) return T.noReviewHelp;
  if (current.selfSubmittedAt !== null) return T.selfIn;
  if (current.next === 'write_self') return T.noDueDate;
  return stageIndex(current.cycle.state) > stageIndex('self_review') ? T.selfClosed : T.nothingDue;
}

/** A review that waits on the person: their self review to write, or their result to read and acknowledge. */
export const needsYou = (item: Pick<WsReviewMineItem, 'next'>): boolean => item.next === 'write_self' || item.next === 'acknowledge';
