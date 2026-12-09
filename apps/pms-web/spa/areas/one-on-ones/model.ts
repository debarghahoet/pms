// What the one-on-ones screens work out from the API's answers: the URL's search, a person's side of a meeting, how
// a time is typed, and what a date is from today. Pure, so the tests can reach it without a screen.
import type { WsMeeting, WsMeetingActionRow, WsMeetingSummary } from '@pms/contracts/api';
import { daysBetween, formatDate } from '../../format.ts';
import { ONE_ON_ONES } from './copy.ts';

export type OneOnOnesTab = 'upcoming' | 'past' | 'actions' | 'everyone';
export type ActionOwner = 'me' | 'them' | 'all';
export type ActionState = 'open' | 'done' | 'all';
export type EveryoneWhen = 'upcoming' | 'past';

/** The list page's query string. Every key is set or undefined (exactOptionalPropertyTypes). */
export interface OneOnOnesSearch {
  tab?: OneOnOnesTab | undefined;
  owner?: ActionOwner | undefined;
  state?: ActionState | undefined;
  when?: EveryoneWhen | undefined;
  schedule?: string | undefined;
}

export function oneOnOnesSearch(search: Record<string, unknown>): OneOnOnesSearch {
  const tab = search.tab;
  const owner = search.owner;
  const state = search.state;
  const when = search.when;
  return {
    tab: tab === 'upcoming' || tab === 'past' || tab === 'actions' || tab === 'everyone' ? (tab === 'upcoming' ? undefined : tab) : undefined,
    owner: owner === 'them' || owner === 'all' ? owner : undefined,
    state: state === 'done' || state === 'all' ? state : undefined,
    when: when === 'past' ? when : undefined,
    schedule: typeof search.schedule === 'string' && search.schedule !== '' ? search.schedule : undefined,
  };
}

/** A meeting page's query string: the one overlay open, if any (`reschedule`, `cancel`, `complete`, `action`, or `item:<id>`). */
export interface MeetingSearch {
  do?: string | undefined;
}

export function meetingSearch(search: Record<string, unknown>): MeetingSearch {
  return { do: typeof search.do === 'string' && search.do !== '' ? search.do : undefined };
}

/** The list's address for a tab and its filters, leaving the defaults out of the URL. */
export function listHref(search: OneOnOnesSearch): string {
  const parts: string[] = [];
  if (search.tab !== undefined && search.tab !== 'upcoming') parts.push(`tab=${search.tab}`);
  if (search.owner !== undefined && search.owner !== 'me') parts.push(`owner=${search.owner}`);
  if (search.state !== undefined && search.state !== 'open') parts.push(`state=${search.state}`);
  if (search.when !== undefined && search.when !== 'upcoming') parts.push(`when=${search.when}`);
  if (search.schedule !== undefined) parts.push(`schedule=${encodeURIComponent(search.schedule)}`);
  return parts.length === 0 ? '/one-on-ones' : `/one-on-ones?${parts.join('&')}`;
}

export const meetingHref = (id: string): string => `/one-on-ones/meetings/${id}`;

/** The tab the list shows: the tab of everyone's meetings is an administrator's, and anyone else is on Upcoming. */
export const visibleTab = (tab: OneOnOnesTab | undefined, admin: boolean): OneOnOnesTab => (tab === 'everyone' && !admin ? 'upcoming' : (tab ?? 'upcoming'));

/** A meeting as its page reads it, without the content. */
export type Meeting = WsMeeting['meeting'];

/** Who is who on a meeting, from the signed-in person's side. */
export interface Side {
  readonly me: string;
  readonly name: (personId: string) => string;
}

export const sideOf = (meeting: Pick<Meeting, 'organizer' | 'participant'>, me: string): Side => ({
  me,
  name: (id) => (id === meeting.organizer.id ? meeting.organizer.displayName : id === meeting.participant.id ? meeting.participant.displayName : ''),
});

/** The other person of a meeting, from the viewer's side; an administrator looking in has neither side. */
export function otherPerson(meeting: Pick<WsMeetingSummary, 'organizer' | 'participant'>, me: string) {
  return meeting.organizer.id === me ? meeting.participant : meeting.organizer;
}

/** A time as typed ("15:30", "1530", "3pm", "3:30 pm") to `HH:MM`, or null when it is not one. Empty is `''`. */
export function parseTime(text: string): string | '' | null {
  const value = text.trim().toLowerCase().replace(/\s+/g, '');
  if (value === '') return '';
  const match = /^(\d{1,2})(?::?(\d{2}))?(am|pm)?$/.exec(value);
  if (match === null) return null;
  let hours = Number(match[1]);
  const minutes = match[2] === undefined ? 0 : Number(match[2]);
  const meridiem = match[3];
  if (minutes > 59) return null;
  if (meridiem !== undefined) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (meridiem === 'pm' ? 12 : 0);
  } else if (hours > 23) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Whether a date is `YYYY-MM-DD` and a real day on or after `today`. */
export function isDayFrom(date: string, today: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today && safeDaysBetween(today, date) !== null;
}

function safeDaysBetween(from: string, to: string): number | null {
  try {
    return daysBetween(from, to);
  } catch {
    return null;
  }
}

/** A date for a list: no year in the current one. */
export const shortDate = (date: string, today: string): string => formatDate(date, { dense: true, today });

/** A meeting's day, and its start time (`15:30 IST`) when it has one, for a line of words. */
export const whenOf = (meeting: Pick<WsMeetingSummary, 'scheduledOn' | 'startTime'>, today: string): string =>
  meeting.startTime === null ? shortDate(meeting.scheduledOn, today) : `${shortDate(meeting.scheduledOn, today)}, ${ONE_ON_ONES.time(meeting.startTime)}`;

/** A meeting still scheduled whose day has gone by: nobody marked it completed. */
export const isOverdue = (meeting: Pick<WsMeetingSummary, 'state' | 'scheduledOn'>, today: string): boolean => meeting.state === 'scheduled' && meeting.scheduledOn < today;

/** An action item row's due date has gone by while it is open. */
export const isLate = (row: Pick<WsMeetingActionRow['item'], 'dueOn' | 'done'>, today: string): boolean => !row.done && row.dueOn !== null && row.dueOn < today;
