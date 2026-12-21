// The pilot's notification email (P12): builder D writes it. Until then nothing is queued and nothing is sent.
// - `queueEmailFor(db, item, now)`: called by `notify` for a new item of a kind that emails; writes the `notification` outbox row.
// - `flushOutbox(env, now)`: called by every scheduled run and by API-411; sends (or captures) the due outbox rows; how many it handled.
import type { IsoInstant } from '@pms/platform/time';
import type { NotifyItem, PilotNotifyEnv } from './item.ts';

/** Queues the email for a new item. Stub: queues nothing. */
export function queueEmailFor(db: D1Database, item: NotifyItem, now: IsoInstant): Promise<void> {
  void db;
  void item;
  void now;
  return Promise.resolve();
}

/** Sends or captures the outbox's due pilot email; how many rows it handled. Stub: handles none. */
export function flushOutbox(env: PilotNotifyEnv, now: IsoInstant): Promise<number> {
  void env;
  void now;
  return Promise.resolve(0);
}
