// My team's pure helpers for its lazy chunk: which people the table shows and in what order, how many things need a look,
// the attention list's rows, how long someone has been here, and where each thing opens. Words come from ./copy.ts; the route's
// own facts (eager) are in ./route.ts.
import { needsAttention, type WsTeam, type WsTeamAttentionItem, type WsTeamMember, type WsTeamPerson } from '@pms/contracts/api';
import { daysBetween, formatDate } from '../../format.ts';
import { TEAM, PERSON } from './copy.ts';
import { type AttentionRow, personHref, type TeamShow } from './route.ts';

/** Whether anything needs a look on them: the contract's one rule (`needsAttention`), which Home's list and a person's page read too. */
export const memberNeedsAttention = (member: Pick<WsTeamMember, 'attention'>): boolean => needsAttention(member.attention);

/** The people the table shows for a filter: all of them, those who report directly, or those who need a look. */
export function peopleFor(people: readonly WsTeamMember[], show: TeamShow | undefined): WsTeamMember[] {
  if (show === 'direct') return people.filter((m) => m.direct);
  if (show === 'attention') return people.filter(memberNeedsAttention);
  return [...people];
}

/** The table's order: those who need a look first, then by name. */
export function sortedPeople(people: readonly WsTeamMember[]): WsTeamMember[] {
  return [...people].sort((a, b) => Number(memberNeedsAttention(b)) - Number(memberNeedsAttention(a)) || a.person.displayName.localeCompare(b.person.displayName));
}

/** The page size of the people table. */
export const PEOPLE_PAGE = 10;

const WORDS = TEAM.attention.kind;

/** What an attention item says. */
export function attentionText(item: Pick<WsTeamAttentionItem, 'kind' | 'count'>): string {
  switch (item.kind) {
    case 'checkins_overdue':
      return WORDS.checkins_overdue(item.count);
    case 'goals_not_updated':
      return WORDS.goals_not_updated(item.count);
    case 'reviews_waiting':
      return WORDS.reviews_waiting();
    case 'actions_overdue':
      return WORDS.actions_overdue(item.count);
    case 'goals_at_risk':
      return WORDS.goals_at_risk(item.count);
    case 'targets_behind':
      return WORDS.targets_behind(item.count);
  }
}

/** The team's attention items as the list's rows: each opens the person's page at the quarter. */
export function attentionRows(items: readonly WsTeamAttentionItem[], period: string | undefined): AttentionRow[] {
  return items.map((item) => ({ key: `${item.kind}:${item.person.id}`, kind: item.kind, href: personHref(item.person.id, period), title: item.person.displayName, meta: attentionText(item), urgency: item.kind === 'checkins_overdue' || item.kind === 'actions_overdue' ? 'overdue' : null }));
}

/** The latest figure of a weekly series, and its date, for the chart's legend; null when the series has none. */
export function latestPoint(weeks: readonly string[], values: readonly (number | null)[]): { date: string; value: number } | null {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const value = values[i];
    const date = weeks[i];
    if (value !== null && value !== undefined && date !== undefined) return { date, value };
  }
  return null;
}

/** The first figure of a weekly series that has one. */
export function firstPoint(weeks: readonly string[], values: readonly (number | null)[]): { date: string; value: number } | null {
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    const date = weeks[i];
    if (value !== null && value !== undefined && date !== undefined) return { date, value };
  }
  return null;
}

/** The series' non-empty values, for a sparkline: a line needs two. */
export const trendOf = (values: readonly (number | null)[]): number[] => {
  const real = values.filter((v): v is number => v !== null);
  return real.length >= 2 ? real : [];
};

/** Whole years and months between a joining day and today; null when there is no joining day or it is after today. */
export function tenureOf(joinedOn: string | null, today: string): { years: number; months: number } | null {
  if (joinedOn === null || joinedOn > today) return null;
  const months = (Number(today.slice(0, 4)) - Number(joinedOn.slice(0, 4))) * 12 + (Number(today.slice(5, 7)) - Number(joinedOn.slice(5, 7))) - (Number(today.slice(8, 10)) < Number(joinedOn.slice(8, 10)) ? 1 : 0);
  return { years: Math.floor(months / 12), months: months % 12 };
}

/** A date in a dense list, "Fri 26 Feb", or "Today" and "Tomorrow" for those two. */
export function whenText(date: string, today: string): string {
  const days = daysBetween(today, date);
  if (days === 0) return TEAM.dates.today;
  if (days === 1) return TEAM.dates.tomorrow;
  return formatDate(date, { dense: true, today });
}

/** The line under a person's name in the drawer and header: their role and department. */
export const roleLine = (person: Pick<WsTeamMember['person'], 'designation' | 'department'>): string => TEAM.drawer.designation(person.designation, person.department?.name ?? null);

/** The page header's line: role, department and tenure. */
export function personMeta(data: Pick<WsTeamPerson, 'person' | 'joinedOn' | 'today'>): string {
  const tenure = tenureOf(data.joinedOn, data.today);
  return PERSON.meta([data.person.designation, data.person.department?.name ?? null, tenure === null ? null : PERSON.tenure(tenure.years, tenure.months)]);
}

/** A target's pace word; "Not started" before its period begins. */
export const paceText = (pace: WsTeamPerson['targets']['items'][number]['pace']): string => (pace === null ? PERSON.cards.targets.notStarted : PERSON.cards.targets.pace[pace]);

/** The team's period key to put in an address: the current quarter is left out. */
export const periodInAddress = (period: string, current: string): string | undefined => (period === current ? undefined : period);

/** How many people the dashboard lists (the header's count). */
export const peopleCount = (data: Pick<WsTeam, 'people'>): number => data.people.length;

/** The mean of a series' values over the weeks (or months) the chart shows, rounded; null when it has none. It is the legend's total: a different fact from the tile's figure, which is where the series stands now (ui-standards 5.3). */
export function seriesAverage(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return present.length === 0 ? null : Math.round(present.reduce((sum, value) => sum + value, 0) / present.length);
}
