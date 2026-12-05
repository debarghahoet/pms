// The data key lifecycle on a migrated local D1 (08 §12.3, §12.4): creation, the one active key,
// races between isolates and lazy KEK rotation. The steps run in order on one database.
// Each `contentKeys` stands for an isolate; KEKs are generated per run, never kept in a file.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations } from '../../../../db/test-migrations.ts';
import { AppError } from '../../errors/index.ts';
import { token } from '../../ids/index.ts';
import { Budget, REQUEST_LIMITS } from '../../quota/index.ts';
import type { IsoDate, IsoInstant } from '../../time/index.ts';
import { type Aad, type ContentKeys, contentKeys, importKeks, keyRing, open, seal } from '../content.ts';
import { type DataKeyStore, d1DataKeyStore } from './data-key.ts';

const NOW = '2027-04-05T04:30:00.000Z' as IsoInstant;
const day = (s: string) => s as IsoDate;
const AAD: Aad = { kind: 'row', table: 'record_version', column: 'content_ct', rowId: 'r-1', version: 1 };

const V1 = token(32);
const V2 = token(32);
const isolate = async (secrets: Record<string, string>) => contentKeys(await importKeks(secrets));
const store = () => d1DataKeyStore(env.DB, new Budget(REQUEST_LIMITS));
const ring = (keys: ContentKeys, s: DataKeyStore = store()) => keyRing({ keys, store: s, yearStartMonth: 4, now: () => NOW });

interface KeyRow {
  key_id: string;
  state: string;
  kek_id: string;
  version: number;
  wrapped_dek: string;
}
async function keyRows(): Promise<Record<string, KeyRow>> {
  const { results } = await env.DB.prepare('SELECT key_id, state, kek_id, version, wrapped_dek FROM data_key').all<KeyRow>();
  return Object.fromEntries(results.map((r) => [r.key_id, r]));
}

async function reason(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    if (e instanceof AppError) return e.reason;
    throw e;
  }
  return 'no error';
}

let a: ContentKeys;
let b: ContentKeys;
let ct2029 = '';
let ct2031 = '';

beforeAll(async () => {
  await applyMigrations(env.DB);
  a = await isolate({ CONTENT_KEK_V1: V1, KEK_CURRENT: '1' });
  b = await isolate({ CONTENT_KEK_V1: V1, KEK_CURRENT: '1' });
});

describe('data keys, in order', () => {
  it("creates the first year's key active, and a second isolate reuses it", async () => {
    const fromA = await seal(ring(a), 'from a', AAD, day('2030-05-01'));
    const first = (await keyRows()).dk2030;
    expect(first).toMatchObject({ state: 'active', kek_id: 'v1', version: 1 });
    const fromB = await seal(ring(b), 'from b', AAD, day('2030-06-01'));
    expect(Object.keys(await keyRows())).toEqual(['dk2030']);
    expect((await keyRows()).dk2030?.wrapped_dek).toBe(first?.wrapped_dek);
    expect(await open(ring(a), fromB, AAD)).toBe('from b');
    expect(await open(ring(b), fromA, AAD)).toBe('from a');
  });

  it("creates one key when two isolates race for a new year; the loser uses the winner's", async () => {
    const [c, d] = await Promise.all([isolate({ CONTENT_KEK_V1: V1, KEK_CURRENT: '1' }), isolate({ CONTENT_KEK_V1: V1, KEK_CURRENT: '1' })]);
    const [fromC, fromD] = await Promise.all([seal(ring(c), 'from c', AAD, day('2031-05-01')), seal(ring(d), 'from d', AAD, day('2031-05-02'))]);
    expect(await open(ring(d), fromC, AAD)).toBe('from c');
    expect(await open(ring(c), fromD, AAD)).toBe('from d');
    ct2031 = fromC;
  });

  it("demotes last year's key when the next year's is created: one active key (ux_data_key_active)", async () => {
    const rows = await keyRows();
    expect(rows.dk2031).toMatchObject({ state: 'active', version: 1 });
    expect(rows.dk2030).toMatchObject({ state: 'decrypt_only', version: 2 });
  });

  it('creates a key for an earlier year as decrypt_only and leaves the newest active', async () => {
    ct2029 = await seal(ring(a), 'back-dated', AAD, day('2029-06-01'));
    const rows = await keyRows();
    expect(rows.dk2029).toMatchObject({ state: 'decrypt_only', version: 1 });
    expect(rows.dk2031?.state).toBe('active');
    expect(rows.dk2030?.state).toBe('decrypt_only');
  });

  it("still seals under a decrypt_only key, because the key follows the row's date (§12.2)", async () => {
    const late = await seal(ring(await isolate({ CONTENT_KEK_V1: V1, KEK_CURRENT: '1' })), 'late draft', AAD, day('2030-07-01'));
    expect(late.split('.')[1]).toBe('dk2030');
    expect(await open(ring(a), late, AAD)).toBe('late draft');
  });

  it('re-wraps a key under the current KEK on first use; then V1 can be removed (§12.4)', async () => {
    const before = (await keyRows()).dk2030;
    const rotated = await isolate({ CONTENT_KEK_V1: V1, CONTENT_KEK_V2: V2, KEK_CURRENT: '2' });
    const ct = await seal(ring(a), 'across a rotation', AAD, day('2030-05-02'));
    expect(await open(ring(rotated), ct, AAD)).toBe('across a rotation');
    const after = (await keyRows()).dk2030;
    expect(after).toMatchObject({ kek_id: 'v2', version: (before?.version ?? 0) + 1 });
    expect(after?.wrapped_dek).not.toBe(before?.wrapped_dek);

    const v2Only = await isolate({ CONTENT_KEK_V2: V2, KEK_CURRENT: '2' });
    expect(await open(ring(v2Only), ct, AAD)).toBe('across a rotation');
    const v1Only = await isolate({ CONTENT_KEK_V1: V1, KEK_CURRENT: '1' });
    expect(await reason(open(ring(v1Only), ct, AAD))).toBe('crypto_kek_missing');

    await seal(ring(rotated), 'a new year', AAD, day('2033-05-01'));
    expect((await keyRows()).dk2033).toMatchObject({ state: 'active', kek_id: 'v2' });
  });

  it('never fails an open because the re-wrap lost a race (stale)', async () => {
    const s = store();
    expect((await keyRows()).dk2031?.kek_id).toBe('v1');
    await expect(s.rewrap('dk2031', 99, 'unused', 'v2', NOW)).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
    const losing: DataKeyStore = {
      get: (keyId) => s.get(keyId),
      create: (key) => s.create(key),
      rewrap: () => Promise.reject(new AppError('CONFLICT_STALE', { reason: 'd1:stale' })),
    };
    const rotated = await isolate({ CONTENT_KEK_V1: V1, CONTENT_KEK_V2: V2, KEK_CURRENT: '2' });
    expect(await open(ring(rotated, losing), ct2031, AAD)).toBe('from c');
    expect((await keyRows()).dk2031).toMatchObject({ kek_id: 'v1', version: 2 });
  });

  it('fails closed on a destroyed key and on KEK secrets that are wrong', async () => {
    await env.DB.prepare(`UPDATE data_key SET state = 'destroyed', version = version + 1 WHERE key_id = 'dk2029'`).run();
    const fresh = await isolate({ CONTENT_KEK_V1: V1, KEK_CURRENT: '1' });
    expect(await reason(open(ring(fresh), ct2029, AAD))).toBe('crypto_key_destroyed');
    expect(await reason(importKeks({ CONTENT_KEK_V1: token(16), KEK_CURRENT: '1' }))).toBe('crypto_kek_invalid');
    expect(await reason(importKeks({ CONTENT_KEK_V1: V1, KEK_CURRENT: '2' }))).toBe('crypto_kek_current_missing');
    expect(await reason(importKeks({ CONTENT_KEK_V1: V1 }))).toBe('crypto_kek_current_missing');
  });
});
