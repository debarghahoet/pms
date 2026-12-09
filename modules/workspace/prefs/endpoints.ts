// API-345 and API-346 (packages/contracts/api/ws-prefs.ts): the signed-in person's own preferences. Self only by
// construction: both statements are keyed on ctx.actor.personId, and no input names a person. A set is a plain
// replace, not audited (it holds no person's data, only which tours they have seen).
import { WS_PREF_KEYS, WS_PREFS_ENDPOINTS, type WsPrefKey, type WsPrefValue } from '@pms/contracts/api';
import { endpoint, prepare, wsAll, wsWrite, type WsRoute } from '../core/index.ts';

const KNOWN: ReadonlySet<string> = new Set(WS_PREF_KEYS);

export const prefsEndpoints: readonly WsRoute[] = [
  endpoint(WS_PREFS_ENDPOINTS['API-345'], async (ctx) => {
    const found = await wsAll<{ key: string; value_json: string }>(
      ctx,
      'SELECT key, value_json FROM ws_pref WHERE person_id = :me ORDER BY key LIMIT 100',
      { me: ctx.actor.personId },
    );
    const prefs: Partial<Record<WsPrefKey, WsPrefValue>> = {};
    // a key that has since left the list is not shown: the contract's list is the only one the client knows
    for (const row of found) if (KNOWN.has(row.key)) prefs[row.key as WsPrefKey] = JSON.parse(row.value_json) as WsPrefValue;
    return { prefs };
  }),

  endpoint(WS_PREFS_ENDPOINTS['API-346'], async (ctx, { body }) => {
    await wsWrite(ctx, [
      prepare(
        ctx.db,
        `INSERT INTO ws_pref (person_id, key, value_json, updated_at) VALUES (:me, :key, :value, :at)
         ON CONFLICT (person_id, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        { me: ctx.actor.personId, key: body.key, value: JSON.stringify(body.value), at: ctx.now },
      ),
    ]);
    return { key: body.key, value: body.value };
  }),
];
