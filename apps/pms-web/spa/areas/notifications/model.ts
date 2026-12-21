// What the Notifications page and its row work out from an item: unread, the view, the glyph, the sentence and the line under it. Pure, so tests
// hold them without the page. No state of an item is shown by colour alone: unread is a dot and a word for a screen reader, done a ticked glyph and "Done".
import type { IconName } from '@pms/ui';
import type { PilotNotification, PilotNotificationKind } from '@pms/contracts/api';
import { daysBetween, formatDate, formatEventDate, istDateOf } from '../../format.ts';
import { NOTIFICATIONS as COPY } from './copy.ts';

export const SHOWS = ['unread', 'all'] as const;
export type NotificationsShow = (typeof SHOWS)[number];

/** The page's query string: which view. Not a loader dependency: the page reads every item once, and the switch only filters them. */
export interface NotificationsSearch {
  show?: NotificationsShow | undefined;
}
export function notificationsSearch(search: Record<string, unknown>): NotificationsSearch {
  return { show: SHOWS.find((show) => show === search.show) };
}
/** The address of a view: Unread is the page's own address. */
export const notificationsHref = (show: NotificationsShow): string => (show === 'all' ? '/notifications?show=all' : '/notifications');

/** The bell's number counts these: not read and not done. */
export const isUnread = (item: PilotNotification): boolean => item.readAt === null && !item.done;

/** The items a view shows, in the order they came (newest first). */
export const viewOf = (items: readonly PilotNotification[], show: NotificationsShow): readonly PilotNotification[] => (show === 'all' ? items : items.filter(isUnread));

/** Each kind's bare glyph: the module it is about. A done item takes the ticked circle instead. */
const KIND_GLYPH: Readonly<Record<PilotNotificationKind, IconName>> = {
  rating_due: 'clipboard',
  rating_last_call: 'clipboard',
  checkin_due: 'calendar',
  checkin_last_call: 'calendar',
  self_feedback_asked: 'message',
};
export const glyphOf = (item: PilotNotification): IconName => (item.done ? 'check-circle' : KIND_GLYPH[item.kind]);

/** A last call that is still open is amber: the one place urgency shows (ui-standards 4, list item icons). */
export const urgencyOf = (item: PilotNotification): 'soon' | null => (!item.done && (item.kind === 'rating_last_call' || item.kind === 'checkin_last_call') ? 'soon' : null);

/** How long ago an instant was, as a person says it; from two days on it is the date. `now` is epoch milliseconds. */
export function relativeTime(instant: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(instant)) / 60_000);
  if (minutes < 1) return COPY.time.now;
  if (minutes < 60) return COPY.time.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return COPY.time.hours(hours);
  const days = daysBetween(istDateOf(instant), istDateOf(now));
  if (days <= 1) return COPY.time.yesterday;
  if (days < 7) return COPY.time.days(days);
  return formatEventDate(instant, { today: istDateOf(now) });
}

/** The row's second line: its state if it has one (Done), when it came, and a reminder's deadline. The words are muted; each is said once. */
export function metaOf(item: PilotNotification, now: number): string {
  const today = istDateOf(now);
  const parts = [
    ...(item.done ? [COPY.done] : []),
    relativeTime(item.createdAt, now),
    ...(item.dueOn !== null && !item.done ? [COPY.due(formatDate(item.dueOn, { today }))] : []),
  ];
  return parts.join(' · ');
}
