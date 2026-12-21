// "Run reminders now" (API-411; P12): admins only, and never in production (404 `not_here`). It settles and makes today's reminders and
// flushes the outbox, as the scheduled run does without its time-of-day gate (locally nothing fires the cron, so this is how the demo and the
// email panel get data). On a weekend it makes no reminders: they are made on working days only. The counts it answers are of this run.
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { endpoint, forbidden, type WsRoute } from '@pms/workspace';
import { flushOutbox } from './email.ts';
import type { PilotNotifyEnv } from './item.ts';
import { runReminders, settleAll } from './reminders.ts';

export const runRoutes: readonly WsRoute[] = [
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-411'], async (ctx) => {
    if (ctx.env.ENVIRONMENT === 'production') throw new AppError('NOT_FOUND', { reason: 'not_here' });
    if (!ctx.actor.isAdmin) throw forbidden('pilot_notify_admin_only');
    const settled = await settleAll(ctx.db, ctx.today, ctx.now);
    const made = await runReminders(ctx.db, ctx.today, ctx.now);
    const emailed = await flushOutbox({ ...ctx.env, DB: ctx.db } as PilotNotifyEnv, ctx.now);
    return { today: ctx.today, made, settled, emailed };
  }),
];
