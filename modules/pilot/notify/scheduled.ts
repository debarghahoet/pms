// The pilot's scheduled run (P12): apps/pms-web/src/index.ts calls it from the Worker's `scheduled` handler, only where PRODUCT is "pilot"
// (wrangler.pilot.toml's cron, every 15 minutes).
// - every run: flush the email outbox (due emails are sent, or captured where the site does not send);
// - on a working day from 09:00 to 19:00 IST: settle what cleared, then make the day's reminders (`runReminders`'s issue rule and the
//   dedupe keys make a run every 15 minutes cheap and harmless, and a missed run is made up by the next);
// - once a day, in the first run after 09:00 IST: delete the items older than 90 days.
// A step that fails is logged and the others still run: a broken outbox must not stop the reminders.
import { log } from '@pms/platform/log';
import { type IsoInstant, istClock, nowUtc } from '@pms/platform/time';
import { flushOutbox } from './email.ts';
import type { PilotNotifyEnv } from './item.ts';
import { purgeOld } from './notify.ts';
import { runReminders, settleAll } from './reminders.ts';

/** From when (minutes after 00:00 IST) the day's reminders are made, and until when. */
export const REMINDERS_FROM_MINUTE = 9 * 60;
export const REMINDERS_UNTIL_MINUTE = 19 * 60;
/** The cron's step in minutes: the first run at or after 09:00 falls in [09:00, 09:15). */
const CRON_STEP_MINUTES = 15;

async function step(name: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (e) {
    log.failure('pilot.notify.scheduled_step_failed', e, { step: name });
  }
}

/** What a run at `at` does: the pure decision, so it is tested without a clock. */
export function planOf(at: IsoInstant): { readonly today: ReturnType<typeof istClock>['date']; readonly reminders: boolean; readonly purge: boolean } {
  const clock = istClock(at);
  const inHours = clock.minuteOfDay >= REMINDERS_FROM_MINUTE && clock.minuteOfDay < REMINDERS_UNTIL_MINUTE;
  return {
    today: clock.date,
    reminders: inHours && clock.weekday <= 5,
    purge: clock.minuteOfDay >= REMINDERS_FROM_MINUTE && clock.minuteOfDay < REMINDERS_FROM_MINUTE + CRON_STEP_MINUTES,
  };
}

/** One scheduled run; `scheduledTime` is the cron's time, in milliseconds since the epoch. */
export async function runScheduled(env: PilotNotifyEnv, scheduledTime: number): Promise<void> {
  const now = nowUtc(() => scheduledTime);
  const plan = planOf(now);
  await step('flush', () => flushOutbox(env, now));
  if (plan.reminders) {
    await step('settle', () => settleAll(env.DB, plan.today, now));
    await step('remind', () => runReminders(env.DB, plan.today, now));
  }
  if (plan.purge) await step('purge', () => purgeOld(env.DB, now));
}
