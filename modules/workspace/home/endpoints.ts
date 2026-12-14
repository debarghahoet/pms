// The home module's endpoints (API-330 and API-331; contract packages/contracts/api/ws-home.ts). Both are for the
// signed-in person about themself, so neither names a person: the dashboard is read for `ctx.actor`, and its team block
// is the people below them, its set-up block the admin's. Nothing from another person's private records is read.
import { WS_HOME_ENDPOINTS } from '@pms/contracts/api';
import { endpoint, prepare, type WsRoute, wsWrite } from '../core/index.ts';
import { buildHome } from './build.ts';
import { quarterOf } from './period.ts';

const C = WS_HOME_ENDPOINTS;

export const homeEndpoints: readonly WsRoute[] = [
  // The quarter asked for (the one that holds today's IST date when none is). A later one is not an error: it has nothing yet, and is answered as an
  // empty quarter (its figures over nothing, no weeks, no months), for the screens to say so in words.
  endpoint(C['API-330'], async (ctx, { query }) => {
    const quarter = query.period ?? quarterOf(ctx.today);
    return buildHome(ctx, quarter);
  }),

  // Hides or shows one getting-started list. A preference of the signed-in person alone (key `home.checklist.<audience>`
  // in ws_pref, which the preferences endpoints' list does not carry), so it is not audited, as those are not.
  endpoint(C['API-331'], async (ctx, { body }) => {
    await wsWrite(ctx, [
      prepare(
        ctx.db,
        `INSERT INTO ws_pref (person_id, key, value_json, updated_at) VALUES (:me, :key, :value, :at)
         ON CONFLICT (person_id, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        { me: ctx.actor.personId, key: `home.checklist.${body.audience}`, value: JSON.stringify({ dismissed: body.dismissed }), at: ctx.now },
      ),
    ]);
    return { audience: body.audience, dismissed: body.dismissed };
  }),
];
