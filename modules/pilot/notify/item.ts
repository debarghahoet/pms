// The shapes the notify files share (P12), in a file of their own so that notify.ts, email.ts and the rest import them without importing
// each other (notify.ts calls email.ts; email.ts must never need notify.ts).
import type { PilotNotificationKind, PilotNotificationParams } from '@pms/contracts/api';
import type { IsoDate } from '@pms/platform/time';

/** What `notify` is given to make one item. */
export interface NotifyInput {
  /** Whom it is for. */
  readonly personId: string;
  readonly kind: PilotNotificationKind;
  /** Makes the item once: `rating_due:<manager>:<periodId>`, `checkin_due:<person>:<month>`, `sf_asked:<requestId>`, … */
  readonly dedupeKey: string;
  /** The KPI or self feedback it is about, when it is about one thing. */
  readonly subjectId?: string;
  /** Numbers and ids only (decision 8). */
  readonly params?: PilotNotificationParams;
  /** A reminder's deadline (IST date); none for an event. */
  readonly dueOn?: IsoDate;
}

/** An item `notify` made, as the email outbox is given it. */
export interface NotifyItem {
  readonly id: string;
  readonly personId: string;
  readonly kind: PilotNotificationKind;
  readonly dedupeKey: string;
  readonly subjectId: string | null;
  readonly params: PilotNotificationParams;
  readonly dueOn: IsoDate | null;
}

/**
 * The Worker's bindings as the scheduled run and the outbox read them: the database, and the rest (ENVIRONMENT, APP_ORIGIN, the SMTP
 * secrets, MAIL_ALLOWLIST) as optional configuration that every use checks.
 */
export interface PilotNotifyEnv {
  readonly DB: D1Database;
  readonly [key: string]: unknown;
}
