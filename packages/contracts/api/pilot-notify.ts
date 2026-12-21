// The pilot's notifications (P12; pilot branch only, never merged into main): the inbox (API-405 to API-408), the admin's email
// settings (API-409, API-410) and "run reminders now" (API-411). Paths are under /api/v1/pilot. Server: modules/pilot/notify/.
//
// Read before you use this file:
// - An item stores only what happened: its kind, whom it is for, the KPI or self feedback it is about (`subjectId`), and ids, period
//   ids, months and counts (`PilotNotificationParams`). Never a comment, a rating, a note, a KPI title or a name (decision 8): the
//   screens draw the sentence from the kind and the numbers.
// - Reminders (the kinds with `reminder: true`) are worked out by the scheduled run; events are made by the write that caused them.
//   Every item has a dedupe key, so making it twice makes it once.
// - Done: an item is done when `done_at` is set (its condition cleared), or when it is a reminder whose `due_on` has passed. The second is
//   worked out on read, never stored: GETs never write. Unread is not read and not done.
// - Every exported name starts with `Pilot` or `PILOT_`, so `export *` in the contracts index never clashes.
import { z } from 'zod';
import { BusinessDate, Count, Id, Instant } from './http.ts';
import { PilotMonth, PilotPeriodId } from './pilot.ts';
import type { WsEndpoint } from './ws-org.ts';

// ---------------------------------------------------------------------------------------------------------------
// Kinds

/** What can be in the inbox (decision 7). Built now: #1 to #4 and #8. Later kinds (#5 to #7, #9, #10) are one entry here and one below. */
export const PILOT_NOTIFICATION_KIND = ['rating_due', 'rating_last_call', 'checkin_due', 'checkin_last_call', 'self_feedback_asked'] as const;
export const PilotNotificationKind = z.enum(PILOT_NOTIFICATION_KIND);
export type PilotNotificationKind = z.infer<typeof PilotNotificationKind>;

/** What a kind is, in one place. */
export interface PilotNotificationKindFacts {
  /** Made by the scheduled run from the data, with a deadline (`due_on`); done once its condition clears or its deadline passes. */
  readonly reminder: boolean;
  /** It is also emailed (decision 8: counts, the period and a link only). */
  readonly email: boolean;
  /** Where opening it goes, an SPA path. */
  readonly href: string;
}

/** Every kind's facts: the inbox, the email outbox and `notify` all read this map. */
export const PILOT_NOTIFICATION_KINDS: Readonly<Record<PilotNotificationKind, PilotNotificationKindFacts>> = {
  rating_due: { reminder: true, email: true, href: '/team' }, // #1, to the manager: one item per period
  rating_last_call: { reminder: true, email: true, href: '/team' }, // #2
  checkin_due: { reminder: true, email: true, href: '/kpis' }, // #3, to the person: one item per due month
  checkin_last_call: { reminder: true, email: true, href: '/kpis' }, // #4
  self_feedback_asked: { reminder: false, email: true, href: '/self-feedback' }, // #8, an event
};

/** How long an item is kept (decision 12). */
export const PILOT_NOTIFICATION_KEEP_DAYS = 90;
/** The most items one inbox answer holds, newest first. */
export const PILOT_NOTIFICATIONS_MAX = 100;

/** What an item stores beside its kind (`params_json`): numbers and ids only, never text. */
export const PilotNotificationParams = z.strictObject({
  /** How many KPIs it covers. */
  count: Count.optional(),
  /** The rating period it is about (#1, #2). */
  periodId: PilotPeriodId.optional(),
  /** The check-in due month it is about (#3, #4). */
  month: PilotMonth.optional(),
});
export type PilotNotificationParams = z.infer<typeof PilotNotificationParams>;

/** The settings an admin changes (`pilot_setting.key`). */
export const PILOT_SETTING_KEY = ['email_paused'] as const;
export const PilotSettingKey = z.enum(PILOT_SETTING_KEY);
export type PilotSettingKey = z.infer<typeof PilotSettingKey>;

// ---------------------------------------------------------------------------------------------------------------
// The inbox (API-405 to API-408): the signed-in person's own items only

/** One item as the inbox shows it. */
export const PilotNotification = z.strictObject({
  id: Id,
  kind: PilotNotificationKind,
  createdAt: Instant,
  readAt: Instant.nullable(),
  /** When its condition cleared; null while it has not (a reminder past its deadline is done with `doneAt` null: see `done`). */
  doneAt: Instant.nullable(),
  /** Done: `doneAt` is set, or it is a reminder and `dueOn` is before today. Done items say "Done" and leave the count. */
  done: z.boolean(),
  /** A reminder's deadline (IST date); null for an event. */
  dueOn: BusinessDate.nullable(),
  /** Where opening it goes, an SPA path (the kind's `href`). */
  href: z.string().regex(/^\/[A-Za-z0-9/_?=&.-]*$/).max(200),
  /** How many KPIs it covers (0 for an item about one thing). */
  count: Count,
  periodId: PilotPeriodId.nullable(),
  month: PilotMonth.nullable(),
});
export type PilotNotification = z.infer<typeof PilotNotification>;

/** API-405's query: the unread items (the default) or all of them. */
export const PilotNotificationQuery = z.strictObject({ show: z.enum(['unread', 'all']).optional() });
export type PilotNotificationQuery = z.infer<typeof PilotNotificationQuery>;

/** API-405: the newest items first, at most PILOT_NOTIFICATIONS_MAX, and how many are unread. */
export const PilotNotificationList = z.strictObject({ items: z.array(PilotNotification).max(PILOT_NOTIFICATIONS_MAX), unread: Count });
export type PilotNotificationList = z.infer<typeof PilotNotificationList>;

/** API-406: the bell's count: items not read and not done. */
export const PilotNotificationCount = z.strictObject({ unread: Count });
export type PilotNotificationCount = z.infer<typeof PilotNotificationCount>;

export const PilotNotificationParamsId = z.strictObject({ id: Id });
export type PilotNotificationParamsId = z.infer<typeof PilotNotificationParamsId>;

/** API-407 and API-408: the bell's count after the write. */
export const PilotNotificationRead = z.strictObject({ unread: Count });
export type PilotNotificationRead = z.infer<typeof PilotNotificationRead>;

// ---------------------------------------------------------------------------------------------------------------
// Email settings and the run (API-409 to API-411): admins only

/**
 * What the site does with email: `send` (SMTP set, production), `allowlist` (SMTP set, staging: only the addresses in MAIL_ALLOWLIST), or
 * `capture` (no SMTP, or the local site: every email is kept in the outbox as `captured` and never sent). Decisions 2 and 13.
 */
export const PILOT_EMAIL_MODE = ['send', 'capture', 'allowlist'] as const;
export const PilotEmailMode = z.enum(PILOT_EMAIL_MODE);
export type PilotEmailMode = z.infer<typeof PilotEmailMode>;

/** API-409 and API-410's answer: the pause switch, the outbox's counts of the pilot's emails by status, and the mode. */
export const PilotNotifySettings = z.strictObject({
  emailPaused: z.boolean(),
  /** `failed` is the outbox's `dead`: given up after its retries. */
  outbox: z.strictObject({ pending: Count, sent: Count, failed: Count, captured: Count, suppressed: Count }),
  mode: PilotEmailMode,
});
export type PilotNotifySettings = z.infer<typeof PilotNotifySettings>;

/** API-410's body: pause or resume all of the pilot's email. */
export const PilotNotifySettingsBody = z.strictObject({ emailPaused: z.boolean() });
export type PilotNotifySettingsBody = z.infer<typeof PilotNotifySettingsBody>;

/** API-411's answer: what the run did today (IST). */
export const PilotNotifyRunResult = z.strictObject({
  today: BusinessDate,
  /** Items made by this run (an item that already existed is not counted). */
  made: Count,
  /** Items this run marked done. */
  settled: Count,
  /** Emails the outbox handled: sent, captured or given up. */
  emailed: Count,
});
export type PilotNotifyRunResult = z.infer<typeof PilotNotifyRunResult>;

// ---------------------------------------------------------------------------------------------------------------
// The catalogue

export const PILOT_NOTIFY_ENDPOINTS = {
  'API-405': { id: 'API-405', method: 'GET', path: '/api/v1/pilot/notifications', query: PilotNotificationQuery, response: PilotNotificationList },
  'API-406': { id: 'API-406', method: 'GET', path: '/api/v1/pilot/notifications/count', response: PilotNotificationCount },
  'API-407': { id: 'API-407', method: 'POST', path: '/api/v1/pilot/notifications/:id/read', params: PilotNotificationParamsId, response: PilotNotificationRead },
  'API-408': { id: 'API-408', method: 'POST', path: '/api/v1/pilot/notifications/read-all', response: PilotNotificationRead },
  'API-409': { id: 'API-409', method: 'GET', path: '/api/v1/pilot/notify/settings', response: PilotNotifySettings },
  'API-410': { id: 'API-410', method: 'POST', path: '/api/v1/pilot/notify/settings', body: PilotNotifySettingsBody, response: PilotNotifySettings },
  'API-411': { id: 'API-411', method: 'POST', path: '/api/v1/pilot/notify/run', response: PilotNotifyRunResult },
} as const satisfies Record<string, WsEndpoint>;
