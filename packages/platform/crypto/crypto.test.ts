// The jobs-safe half of platform/crypto (08 §12, §A4.7): base64url, the data key's year and envelopes.
import { describe, expect, it } from 'vitest';
import type { IsoDate } from '../time/index.ts';
import { b64url, dataKeyFor, envelopeKeyId, fromB64url, parseEnvelope } from './index.ts';

const d = (s: string) => s as IsoDate;

describe('dataKeyFor', () => {
  it.each([
    ['2027-03-31', 4, 'dk2026', '2026-04-01'],
    ['2027-04-01', 4, 'dk2027', '2027-04-01'],
    ['2027-12-31', 4, 'dk2027', '2027-04-01'],
    ['2028-02-29', 4, 'dk2027', '2027-04-01'],
    ['2026-12-31', 1, 'dk2026', '2026-01-01'],
    ['2027-01-01', 1, 'dk2027', '2027-01-01'],
    ['2027-06-30', 7, 'dk2026', '2026-07-01'],
    ['2027-07-01', 7, 'dk2027', '2027-07-01'],
    ['2027-11-30', 12, 'dk2026', '2026-12-01'],
    ['2027-12-01', 12, 'dk2027', '2027-12-01'],
  ])('%s with the year starting in month %i is %s from %s', (on, month, keyId, fyStart) => {
    expect(dataKeyFor(d(on), month)).toEqual({ keyId, fyStart });
  });

  it('refuses a month outside 1 to 12 and a non-date', () => {
    for (const month of [0, 13, 4.5, Number.NaN]) expect(() => dataKeyFor(d('2027-04-01'), month)).toThrow(RangeError);
    for (const on of ['2027-02-30', '2027-04-01T00:00:00.000Z', '']) expect(() => dataKeyFor(d(on), 4)).toThrow(RangeError);
  });
});

describe('base64url', () => {
  it('round-trips every length and byte value', () => {
    for (let n = 0; n < 70; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) % 256);
      const s = b64url(bytes);
      expect(s).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(fromB64url(s)).toEqual(bytes);
    }
  });

  it('refuses padding, the standard alphabet and impossible lengths', () => {
    for (const s of ['AA==', 'a+b/', 'abcde', 'a b']) expect(() => fromB64url(s)).toThrow(RangeError);
  });
});

describe('parseEnvelope', () => {
  const iv = b64url(new Uint8Array(12));
  const sealed = b64url(new Uint8Array(16));

  it('reads the key id of a v1 envelope without any key', () => {
    expect(envelopeKeyId(`v1.dk2027.${iv}.${sealed}`)).toBe('dk2027');
    expect(parseEnvelope(`v1.dk2027.${iv}.${sealed}`)?.sealed.length).toBe(16);
  });

  it('returns null for anything else', () => {
    for (const s of [
      '',
      `v2.dk2027.${iv}.${sealed}`,
      `v1.k2027.${iv}.${sealed}`,
      `v1.dk2027.${b64url(new Uint8Array(11))}.${sealed}`,
      `v1.dk2027.${iv}.${b64url(new Uint8Array(15))}`,
      `v1.dk2027.${iv}.${sealed}.x`,
      `v1.dk2027.${iv}.a=`,
    ]) {
      expect(parseEnvelope(s)).toBeNull();
    }
  });
});

describe('layering (LL-19)', () => {
  // pms-jobs may import this folder's index.ts and dal/, so neither may reach the code that decrypts.
  const sources = import.meta.glob<string>(['./**/*.ts', '!./**/*.test.ts', '!./content.ts', '!./content/**'], {
    query: '?raw',
    import: 'default',
    eager: true,
  });

  it('keeps everything but content.ts free of imports of content', () => {
    expect(Object.keys(sources)).toContain('./index.ts');
    for (const [path, text] of Object.entries(sources)) {
      const specifiers = [...text.matchAll(/\bfrom\s+'([^']+)'|\bimport\(\s*'([^']+)'\s*\)/g)].map((m) => m[1] ?? m[2] ?? '');
      expect(specifiers.filter((s) => /(^|\/)content(\.ts)?(\/|$)/.test(s)), path).toEqual([]);
    }
  });
});
