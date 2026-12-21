// The Notifications page's words and the bell's (docs/design/voice-and-tone.md; P12). Every sentence is drawn from a kind and its numbers:
// an item keeps no names, titles or text (decision 8), so none is ever written here.
import type { PilotNotification, PilotNotificationKind } from '@pms/contracts/api';
import { periodLabel } from '@pms/contracts/api';
import { plural } from '../../shared/counts.ts';

/** The KPIs an item covers, as words: "3 KPIs" (an item that kept no count says "your KPIs"). */
const kpis = (count: number, none: string): string => (count > 0 ? plural(count, 'KPI', 'KPIs') : none);

/**
 * The check-in's due month, said so it reads right for a block of one, two or three months (an item keeps the due month, which is the block's last):
 * ", up to December 2026". Nothing when the item kept none.
 */
const upTo = (item: PilotNotification): string => (item.month === null ? '' : `, up to ${periodLabel(item.month)}`);

export const NOTIFICATIONS = {
  title: 'Notifications',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: 'Reminders to rate and to check in, and requests for your self feedback.',
  /** The view switch: Unread is the default. */
  switch: { label: 'Show', unread: 'Unread', all: 'All' } as const,
  markAll: 'Mark all read',
  marking: 'Marking…',
  /** The card the items sit on the page in. */
  card: { heading: 'Inbox', caption: 'Your notifications, newest first' },
  /** What the empty list says: what will show here (ui-standards 4, Empty card), never a verdict on the person. */
  empty: { unread: 'Nothing new. Reminders and requests will show up here.', all: 'Nothing here yet. Reminders and requests will show up here.' },
  failed: "Notifications couldn't be loaded.",
  /** The popover the bell opens (ui-standards 3.8a): its name, its header's count, and its foot. */
  panel: {
    name: 'Notifications',
    unread: (n: number): string => `${n} unread`,
    seeAll: 'See all',
    emailSettings: 'Email settings',
  },
  /** "Run reminders now" (admins, never in production): the button, and the one line it says after a run. */
  run: {
    heading: 'Reminders',
    button: 'Run reminders now',
    running: 'Running…',
    result: (made: number, settled: number, emailed: number): string =>
      `${plural(made, 'reminder', 'reminders')} made, ${settled} cleared, ${plural(emailed, 'email', 'emails')} handled`,
    failed: "Reminders couldn't be run.",
  },
  /** The row's words: a state, said once. */
  unread: 'Unread',
  done: 'Done',
  due: (date: string): string => `Due ${date}`,
  /** One sentence for each kind, from its numbers. */
  sentence: {
    rating_due: (item: PilotNotification): string => `Rate ${kpis(item.count, "your team's KPIs")} for ${item.periodId === null ? 'this period' : periodLabel(item.periodId)}`,
    rating_last_call: (item: PilotNotification): string =>
      `Last call to rate ${kpis(item.count, "your team's KPIs")} for ${item.periodId === null ? 'this period' : periodLabel(item.periodId)}`,
    checkin_due: (item: PilotNotification): string => `Write your check-in for ${kpis(item.count, 'your KPIs')}${upTo(item)}`,
    checkin_last_call: (item: PilotNotification): string => `Last call to write your check-in for ${kpis(item.count, 'your KPIs')}${upTo(item)}`,
    self_feedback_asked: (): string => 'Your manager asked for your self feedback',
  } as const satisfies Record<PilotNotificationKind, (item: PilotNotification) => string>,
  /** When an item was made, as a person says it: the first word of the row's second line. */
  time: {
    now: 'Just now',
    minutes: (n: number): string => `${plural(n, 'minute', 'minutes')} ago`,
    hours: (n: number): string => `${plural(n, 'hour', 'hours')} ago`,
    yesterday: 'Yesterday',
    days: (n: number): string => `${plural(n, 'day', 'days')} ago`,
  },
  /** The top bar's bell: its name carries the count, as the badge's digits are hidden from a screen reader. */
  bell: {
    tooltip: 'Notifications',
    name: (unread: number | null): string => (unread === null || unread === 0 ? 'Notifications' : `Notifications, ${unread} unread`),
  },
} as const;
