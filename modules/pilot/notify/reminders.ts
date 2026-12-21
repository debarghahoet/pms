// The scheduled reminders, #1 to #4 (P12): builder C writes them. Until then they make and settle nothing.
// - `runReminders(db, today, now)`: works out the day's reminders from the data and makes them with `notify`; how many it made.
// - `settleAll(db, today, now)`: marks done every reminder whose condition cleared; how many it settled.
// - `settleAfterCheckin` and `settleAfterRating`: called by API-375 and API-376 (modules/pilot/kpis/endpoints.ts) after the write
//   succeeds, to settle the reminders that one check-in or one rating may have cleared. A failure there is logged, never the caller's.
// Every rule of who owes what is `checkinOwed` and `ratingOwed` (packages/contracts/api/pilot-periods.ts): nobody re-implements it.
import type { IsoDate, IsoInstant } from '@pms/platform/time';

/** Makes the reminders due today (working days, from 09:00 IST); how many it made. Stub: none. */
export function runReminders(db: D1Database, today: IsoDate, now: IsoInstant): Promise<number> {
  void db;
  void today;
  void now;
  return Promise.resolve(0);
}

/** Marks done every reminder whose condition cleared; how many. Stub: none. */
export function settleAll(db: D1Database, today: IsoDate, now: IsoInstant): Promise<number> {
  void db;
  void today;
  void now;
  return Promise.resolve(0);
}

/** After a check-in on `kpiId` for `month`: settles the check-in reminders it cleared. Stub: does nothing. */
export function settleAfterCheckin(db: D1Database, kpiId: string, month: string, today: IsoDate, now: IsoInstant): Promise<void> {
  void db;
  void kpiId;
  void month;
  void today;
  void now;
  return Promise.resolve();
}

/** After a rating of `kpiId` for `periodId`: settles the rating reminders it cleared. Stub: does nothing. */
export function settleAfterRating(db: D1Database, kpiId: string, periodId: string, today: IsoDate, now: IsoInstant): Promise<void> {
  void db;
  void kpiId;
  void periodId;
  void today;
  void now;
  return Promise.resolve();
}
