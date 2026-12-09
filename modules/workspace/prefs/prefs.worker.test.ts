// API-345 and API-346 on a database as production starts (migrations only): a person's own preferences, replaced on
// a second set, never visible to or writable by anyone else, and kept inside the contract's list and size.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { WS_PREF_VALUE_MAX, WS_PREFS_ENDPOINTS, WsPrefSet } from '@pms/contracts/api';
import { addPerson, call, ctxFor, rows, setupWorkspaceDb, type TestPerson } from '../core/testkit.ts';
import { prefsEndpoints } from './endpoints.ts';

let a: TestPerson;
let b: TestPerson;

beforeAll(async () => {
  await setupWorkspaceDb();
  a = await addPerson('Tech Engineer A');
  b = await addPerson('Product Member A');
});

const done = { version: 1, outcome: 'finished', at: '2026-12-09T05:30:00.000Z' };

describe('preferences', () => {
  it('start empty, as a new person finds them', async () => {
    expect(await call(prefsEndpoints, 'API-345', await ctxFor(a))).toEqual({ prefs: {} });
  });

  it('are set one key at a time, replace the old value, and read back as a key to value map', async () => {
    const set = await call(prefsEndpoints, 'API-346', await ctxFor(a), { body: { key: 'tour.everyone', value: { version: 1, outcome: 'dismissed' } } });
    expect(set).toEqual({ key: 'tour.everyone', value: { version: 1, outcome: 'dismissed' } });
    await call(prefsEndpoints, 'API-346', await ctxFor(a), { body: { key: 'tour.everyone', value: done } });
    await call(prefsEndpoints, 'API-346', await ctxFor(a), { body: { key: 'tour.manager', value: null } });
    expect(await call(prefsEndpoints, 'API-345', await ctxFor(a))).toEqual({ prefs: { 'tour.everyone': done, 'tour.manager': null } });
    expect(await rows('SELECT key FROM ws_pref WHERE person_id = ?1 ORDER BY key', a.id)).toEqual([{ key: 'tour.everyone' }, { key: 'tour.manager' }]);
  });

  it('are the signed-in person\'s alone: another person sees none of them, and setting theirs leaves these as they were', async () => {
    expect(await call(prefsEndpoints, 'API-345', await ctxFor(b))).toEqual({ prefs: {} });
    await call(prefsEndpoints, 'API-346', await ctxFor(b), { body: { key: 'tour.everyone', value: { version: 1, outcome: 'dismissed' } } });
    const mine = await call<{ prefs: Record<string, unknown> }>(prefsEndpoints, 'API-345', await ctxFor(a));
    expect(mine.prefs['tour.everyone']).toEqual(done);
    expect(await rows('SELECT person_id FROM ws_pref WHERE key = ?1 ORDER BY person_id', 'tour.everyone')).toHaveLength(2);
  });

  it('take only the keys on the contract\'s list, and values of at most 2000 characters of JSON', async () => {
    const ctx = await ctxFor(a);
    await expect(call(prefsEndpoints, 'API-346', ctx, { body: { key: 'tour.other', value: 1 } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(call(prefsEndpoints, 'API-346', ctx, { body: { key: 'tour.admin' } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(call(prefsEndpoints, 'API-346', ctx, { body: { key: 'tour.admin', value: 'x'.repeat(WS_PREF_VALUE_MAX - 1) } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(WsPrefSet.safeParse({ key: 'tour.admin', value: 'x'.repeat(WS_PREF_VALUE_MAX - 2) }).success).toBe(true);
    await call(prefsEndpoints, 'API-346', ctx, { body: { key: 'tour.admin', value: 'x'.repeat(WS_PREF_VALUE_MAX - 2) } });
  });

  it('do not show a stored key that has left the list', async () => {
    await call(prefsEndpoints, 'API-346', await ctxFor(b), { body: { key: 'tour.admin', value: { version: 1 } } });
    await env.DB.prepare(`INSERT INTO ws_pref (person_id, key, value_json, updated_at) VALUES (?1, 'old.key', '1', '2026-12-09T05:30:00.000Z')`).bind(b.id).run();
    expect(Object.keys((await call<{ prefs: object }>(prefsEndpoints, 'API-345', await ctxFor(b))).prefs).sort()).toEqual(['tour.admin', 'tour.everyone']);
  });

  it('are served as one GET and one POST on /api/v1/org/prefs', () => {
    expect(prefsEndpoints.map((r) => [r.contract.id, r.contract.method, r.contract.path])).toEqual([
      ['API-345', 'GET', '/api/v1/org/prefs'],
      ['API-346', 'POST', '/api/v1/org/prefs'],
    ]);
    expect(prefsEndpoints.map((r) => r.contract)).toEqual([WS_PREFS_ENDPOINTS['API-345'], WS_PREFS_ENDPOINTS['API-346']]);
  });
});
