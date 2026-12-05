// Sealing and opening in workerd against a migrated local D1 (08 §12.2, D72, D77, §A4.7): the AAD binds
// a value to its place, so a copy anywhere else fails. KEKs are generated per run; no key is in a file.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations } from '../../../db/test-migrations.ts';
import { AppError } from '../errors/index.ts';
import { token } from '../ids/index.ts';
import { Budget, REQUEST_LIMITS } from '../quota/index.ts';
import type { IsoDate, IsoInstant } from '../time/index.ts';
import {
  type Aad,
  type ContentKeys,
  contentKeys,
  importKeks,
  type KeyRing,
  keyRing,
  open,
  openBytes,
  seal,
  sealBytes,
  uploadBytesAad,
} from './content.ts';
import { d1DataKeyStore } from './dal/data-key.ts';
import { b64url, envelopeKeyId, fromB64url } from './index.ts';

const NOW = '2027-04-05T04:30:00.000Z' as IsoInstant;
const day = (s: string) => s as IsoDate;
const row = (rowId = 'r-1', version = 1, column = 'content_ct', table = 'record_version'): Aad => ({
  kind: 'row',
  table,
  column,
  rowId,
  version,
});
const answer = (requestId: string, questionId: string): Aad => ({ kind: 'feedback', requestId, questionId });

let keys: ContentKeys;
const ring = (k: ContentKeys = keys, yearStartMonth = 4): KeyRing =>
  keyRing({ keys: k, store: d1DataKeyStore(env.DB, new Budget(REQUEST_LIMITS)), yearStartMonth, now: () => NOW });

/** The AppError's log-only reason. */
async function reason(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    if (e instanceof AppError) return e.reason;
    throw e;
  }
  return 'no error';
}

/** The envelope with one bit flipped in part `i` (2: the IV, 3: the ciphertext and tag). */
function flipped(envelope: string, i: 2 | 3, at: (length: number) => number): string {
  const parts = envelope.split('.');
  const bytes = fromB64url(parts[i] ?? '');
  const j = at(bytes.length);
  bytes[j] = (bytes[j] ?? 0) ^ 1;
  parts[i] = b64url(bytes);
  return parts.join('.');
}

beforeAll(async () => {
  await applyMigrations(env.DB);
  keys = contentKeys(await importKeks({ CONTENT_KEK_V1: token(32), KEK_CURRENT: '1' }));
});

describe('seal and open', () => {
  it("round-trip text under the row's year key, with a fresh IV every time", async () => {
    const plain = 'Progress on the quarter’s goals — next steps agreed ✓';
    const a = await seal(ring(), plain, row(), day('2030-05-01'));
    const b = await seal(ring(), plain, row(), day('2030-05-01'));
    expect(a).toMatch(/^v1\.dk2030\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
    expect(a).not.toBe(b);
    expect(await open(ring(), a, row())).toBe(plain);
    expect(await open(ring(), await seal(ring(), '', row(), day('2030-05-01')), row())).toBe('');
  });

  it('fail for a value copied to another row, column, version or table (D77)', async () => {
    const ct = await seal(ring(), 'kept in place', row('r-1', 3), day('2030-05-01'));
    expect(await open(ring(), ct, row('r-1', 3))).toBe('kept in place');
    for (const elsewhere of [row('r-2', 3), row('r-1', 3, 'draft_ct'), row('r-1', 4), row('r-1', 3, 'content_ct', 'outcome_version')]) {
      expect(await reason(open(ring(), ct, elsewhere))).toBe('crypto_open_failed');
    }
  });

  it('fail for a changed tag, IV or key id, an unknown key and a non-envelope', async () => {
    await seal(ring(), 'another year', row(), day('2031-05-01')); // dk2031 exists
    const ct = await seal(ring(), 'tamper', row(), day('2030-05-01'));
    expect(await reason(open(ring(), flipped(ct, 3, (n) => n - 1), row()))).toBe('crypto_open_failed');
    expect(await reason(open(ring(), flipped(ct, 3, () => 0), row()))).toBe('crypto_open_failed');
    expect(await reason(open(ring(), flipped(ct, 2, () => 0), row()))).toBe('crypto_open_failed');
    expect(await reason(open(ring(), ct.replace('.dk2030.', '.dk2031.'), row()))).toBe('crypto_open_failed');
    expect(await reason(open(ring(), ct.replace('.dk2030.', '.dk1999.'), row()))).toBe('crypto_key_unknown');
    expect(await reason(open(ring(), 'not an envelope', row()))).toBe('crypto_envelope_invalid');
  });

  it('fail under another KEK: the data key does not unwrap', async () => {
    const ct = await seal(ring(), 'wrapped by ours', row(), day('2030-05-01'));
    const theirs = contentKeys(await importKeks({ CONTENT_KEK_V1: token(32), KEK_CURRENT: '1' }));
    expect(await reason(open(ring(theirs), ct, row()))).toBe('crypto_unwrap_failed');
  });

  it('bind a feedback answer to its request and question only, so it can move into an aggregate (D72)', async () => {
    const ct = await seal(ring(), 'an answer', answer('req-1', 'q-1'), day('2030-05-01'));
    expect(await open(ring(), ct, answer('req-1', 'q-1'))).toBe('an answer');
    expect(await reason(open(ring(), ct, answer('req-1', 'q-2')))).toBe('crypto_open_failed');
    expect(await reason(open(ring(), ct, answer('req-2', 'q-1')))).toBe('crypto_open_failed');
    expect(await reason(open(ring(), ct, row('req-1')))).toBe('crypto_open_failed');
  });

  it('refuse an AAD that could be read two ways; a row id may hold | (import_row)', async () => {
    for (const bad of [
      row('r-1', 1, 'content_ct', 'Record'),
      row('r-1', 1, 'content_ct', 'feedback'),
      row('r-1', 1, 'a|b'),
      row(''),
      row('r-1', 0),
      row('r-1', 1.5),
      answer('req|1', 'q-1'),
      answer('req-1', ''),
    ]) {
      expect(await reason(seal(ring(), 'x', bad, day('2030-05-01')))).toBe('crypto_aad_invalid');
    }
    const unit = row('batch-1:p-1|2030-05-06', 1, 'raw_ct', 'import_row');
    expect(await open(ring(), await seal(ring(), 'a staged row', unit, day('2030-05-06')), unit)).toBe('a staged row');
  });

  it('seal file bytes as iv‖ct‖tag under upload|bytes|<id>|1, the key id beside them (§A4.7)', async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(1000));
    const sealed = await sealBytes(ring(), bytes, uploadBytesAad('u-1'), day('2030-05-01'));
    expect(sealed.keyId).toBe('dk2030');
    expect(sealed.bytes.length).toBe(12 + 1000 + 16);
    expect(await openBytes(ring(), sealed, uploadBytesAad('u-1'))).toEqual(bytes);
    expect(await reason(openBytes(ring(), sealed, uploadBytesAad('u-2')))).toBe('crypto_open_failed');
  });

  it("pick the key from the row's date at the year boundary, with the year start passed in", async () => {
    const keyOn = async (on: string, month: number) => envelopeKeyId(await seal(ring(keys, month), 'x', row(), day(on)));
    expect(await keyOn('2032-03-31', 4)).toBe('dk2031');
    expect(await keyOn('2032-04-01', 4)).toBe('dk2032');
    expect(await keyOn('2035-12-31', 1)).toBe('dk2035');
    expect(await keyOn('2036-01-01', 1)).toBe('dk2036');
  });
});
