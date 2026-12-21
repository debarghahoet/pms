// The pilot's scheduled run (P12): builder C writes it. apps/pms-web/src/index.ts calls it from the Worker's `scheduled` handler, only
// where PRODUCT is "pilot" (wrangler.pilot.toml's cron, every 15 minutes). Until then it does nothing.
// It will: every run, flush the email outbox; on a working day from 09:00 to 19:00 IST, settle and make reminders; once a day, purge.
import type { PilotNotifyEnv } from './item.ts';

/** One scheduled run; `scheduledTime` is the cron's time, in milliseconds since the epoch. Stub: does nothing. */
export function runScheduled(env: PilotNotifyEnv, scheduledTime: number): Promise<void> {
  void env;
  void scheduledTime;
  return Promise.resolve();
}
