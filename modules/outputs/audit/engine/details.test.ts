// AZ-103: details carry allow-listed keys and code-sized values only.
import { AppError } from '@pms/platform/errors';
import { describe, expect, it } from 'vitest';
import { type AuditDetails, DETAIL_KEYS, detailsJson, MAX_DETAIL_ARRAY, MAX_DETAIL_DEPTH, MAX_DETAIL_STRING, MAX_DETAILS_BYTES } from './details.ts';

function reason(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof AppError) return e.reason;
    throw e;
  }
  return undefined;
}

const loose = (v: unknown) => v as AuditDetails;

describe('detailsJson (AZ-103)', () => {
  it('is {} when there are no details, and the JSON of allow-listed ones', () => {
    expect(detailsJson(undefined)).toBe('{}');
    expect(detailsJson({ rows: 3, csvSha256: 'e'.repeat(64) })).toBe(`{"rows":3,"csvSha256":"${'e'.repeat(64)}"}`);
  });

  it('takes setting diffs with old and new values (§A1.3)', () => {
    const diff = { changes: [{ cfg: 'CFG-001', old: '2027-04-01', new: '2027-03-01' }] };
    expect(JSON.parse(detailsJson(diff))).toEqual(diff);
  });

  it('refuses a key off the allow-list, at any depth', () => {
    expect(reason(() => detailsJson(loose({ note: 'x' })))).toBe('audit_details_key');
    expect(reason(() => detailsJson(loose({ changes: [{ cfg: 'CFG-001', comment: 'x' }] })))).toBe('audit_details_key');
  });

  it('refuses a string longer than a code', () => {
    expect(detailsJson({ fields: ['x'.repeat(MAX_DETAIL_STRING)] })).toContain('x');
    expect(reason(() => detailsJson({ fields: ['x'.repeat(MAX_DETAIL_STRING + 1)] }))).toBe('audit_details_string');
  });

  it('refuses a list longer than 100', () => {
    expect(reason(() => detailsJson({ fields: Array.from({ length: MAX_DETAIL_ARRAY + 1 }, () => 'f') }))).toBe('audit_details_array');
  });

  it('refuses nesting deeper than the limit', () => {
    // A key's value is one level down, so a number inside three lists sits at the fourth.
    let deep: unknown = 1;
    for (let i = 1; i < MAX_DETAIL_DEPTH; i++) deep = [deep];
    expect(detailsJson(loose({ rules: deep }))).toBeTruthy();
    expect(reason(() => detailsJson(loose({ rules: [deep] })))).toBe('audit_details_depth');
  });

  it('refuses values that are not JSON data', () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, undefined, 10n, () => 1, new Map(), Symbol('s')]) {
      expect(reason(() => detailsJson(loose({ rows: value })))).toBe('audit_details_value');
    }
  });

  it('refuses details that are not an object', () => {
    for (const value of [null, [], 'rows', 3]) expect(reason(() => detailsJson(loose(value)))).toBe('audit_details_value');
  });

  it('refuses details larger than 4 KB as written', () => {
    const fields = Array.from({ length: 30 }, () => 'f'.repeat(MAX_DETAIL_STRING));
    expect(JSON.stringify({ fields }).length).toBeGreaterThan(MAX_DETAILS_BYTES);
    expect(reason(() => detailsJson({ fields }))).toBe('audit_details_size');
  });

  it('has no repeated key, and every key is a plain identifier', () => {
    expect(new Set(DETAIL_KEYS).size).toBe(DETAIL_KEYS.length);
    for (const key of DETAIL_KEYS) expect(key).toMatch(/^[a-z][A-Za-z0-9]*$/);
  });
});
