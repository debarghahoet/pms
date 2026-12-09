// The workspace's per-person preferences (API-345, API-346): a short list of keys, each holding a small JSON value,
// such as which guided tours a person has finished. Self only: nobody reads or sets another person's. Nothing private
// belongs in a value, and the list is fixed here so a key is a decision, not a free-for-all.
import { z } from 'zod';
import type { WsEndpoint } from './ws-org.ts';

/** The keys a person may set, one per guided tour (apps/pms-web/spa/shared/tour). Add a key here before using it. */
export const WS_PREF_KEYS = ['tour.everyone', 'tour.manager', 'tour.admin'] as const;
export const WsPrefKey = z.enum(WS_PREF_KEYS);
export type WsPrefKey = z.infer<typeof WsPrefKey>;

/** A value may be any JSON, at most this many characters once written out. */
export const WS_PREF_VALUE_MAX = 2000;
export const WsPrefValue = z.json().refine((value) => JSON.stringify(value).length <= WS_PREF_VALUE_MAX, `at most ${WS_PREF_VALUE_MAX} characters`);
export type WsPrefValue = z.infer<typeof WsPrefValue>;

/** API-345: every preference the person has set, key to value. A key they never set is absent. */
export const WsPrefs = z.strictObject({ prefs: z.partialRecord(WsPrefKey, WsPrefValue) });
export type WsPrefs = z.infer<typeof WsPrefs>;

/** API-346's body: one key and its new value, which replaces the old. */
export const WsPrefSet = z.strictObject({ key: WsPrefKey, value: WsPrefValue });
export type WsPrefSet = z.infer<typeof WsPrefSet>;

export const WS_PREFS_ENDPOINTS = {
  'API-345': { id: 'API-345', method: 'GET', path: '/api/v1/org/prefs', response: WsPrefs },
  'API-346': { id: 'API-346', method: 'POST', path: '/api/v1/org/prefs', body: WsPrefSet, response: WsPrefSet },
} as const satisfies Record<string, WsEndpoint>;
