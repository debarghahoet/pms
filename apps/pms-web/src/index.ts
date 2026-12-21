// The Worker: every HTTP request (app.ts), and the pilot's scheduled run (P12: wrangler.pilot.toml's cron, every 15 minutes), which
// runs only where PRODUCT is "pilot". The full product has no cron of its own here; a trigger reaching it does nothing.
import { type PilotNotifyEnv, runScheduled } from '../../../modules/pilot/index.ts';
import { app, type Bindings } from './app';
import { productOf } from './routes';

export default {
  fetch: app.fetch,
  scheduled: async (controller, env) => {
    if (productOf(env) !== 'pilot') return;
    await runScheduled(env as unknown as PilotNotifyEnv, controller.scheduledTime);
  },
} satisfies ExportedHandler<Bindings>;
