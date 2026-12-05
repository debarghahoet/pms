import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import type { IsoDate } from '@pms/platform/time';
import { describe, expect, it } from 'vitest';
import { bootstrapCompanySettingsRow } from '../companySettings.ts';
import { type CompanySettingsRow, readCompanySettingsRow, versionInForce } from './companySettings.ts';

const on = (s: string) => s as IsoDate;
const row = (id: string, seq: number, effectiveFromOn: string | null, over: Partial<CompanySettingsRow> = {}): CompanySettingsRow => ({
  ...bootstrapCompanySettingsRow(id),
  seq,
  effectiveFromOn,
  ...over,
});
const seedWith = (edit: (doc: Record<string, unknown>) => void): string => {
  const doc = JSON.parse(JSON.stringify(COMPANY_SETTINGS_SEED)) as Record<string, unknown>;
  edit(doc);
  return JSON.stringify(doc);
};
const faultOf = (r: CompanySettingsRow) => {
  const result = readCompanySettingsRow(r);
  return 'fault' in result ? result.fault : 'ok';
};

describe('versionInForce (08 §A1.3)', () => {
  const v1 = row('v1', 1, '2026-04-01');
  const v2 = row('v2', 2, '2027-04-01'); // a calendar change from the next year boundary (13 §2.4)
  const v3 = row('v3', 3, '2027-01-15'); // approved after v2, in force sooner

  it('takes the approved row with the latest effective date on or before the date', () => {
    expect(versionInForce([v1, v2, v3], on('2026-04-01'))?.id).toBe('v1');
    expect(versionInForce([v1, v2, v3], on('2027-01-14'))?.id).toBe('v1');
    expect(versionInForce([v1, v2, v3], on('2027-01-15'))?.id).toBe('v3');
    expect(versionInForce([v3, v2, v1], on('2027-03-31'))?.id).toBe('v3');
    expect(versionInForce([v3, v1, v2], on('2027-04-01'))?.id).toBe('v2');
  });

  it('breaks a tie on the date by the highest seq', () => {
    const v4 = row('v4', 4, '2027-01-15');
    expect(versionInForce([v4, v3, v1], on('2027-02-01'))?.id).toBe('v4');
    expect(versionInForce([v1, v3, v4], on('2027-02-01'))?.id).toBe('v4');
  });

  it('ignores rows that are not approved, whatever their dates', () => {
    const states = ['draft', 'pending_approval', 'rejected', 'withdrawn'] as const;
    const others = states.map((state, i) => row(`x${i}`, 10 + i, '2026-12-01', { state }));
    expect(versionInForce([v1, ...others], on('2027-01-01'))?.id).toBe('v1');
    expect(versionInForce([v1, row('null', 9, null)], on('2027-01-01'))?.id).toBe('v1');
  });

  it('finds nothing before the first version', () => {
    expect(versionInForce([v1, v2], on('2026-03-31'))).toBeUndefined();
    expect(versionInForce([], on('2027-01-01'))).toBeUndefined();
  });
});

describe('readCompanySettingsRow', () => {
  it('reads version 1 as the seed, deep-frozen', () => {
    const result = readCompanySettingsRow(bootstrapCompanySettingsRow('v1'));
    if (!('version' in result)) throw new Error('version 1 did not read');
    expect(result.version).toMatchObject({ id: 'v1', seq: 1, effectiveFromOn: '2026-04-01' });
    expect(result.version.settings).toEqual(COMPANY_SETTINGS_SEED);
    expect(Object.isFrozen(result.version.settings.calendar)).toBe(true);
    expect(Object.isFrozen(result.version.settings.objectives.keyResultsPerTeam)).toBe(true);
  });

  it('accepts any key order', () => {
    const reversed = seedWith((doc) => {
      const entries = Object.entries(doc).reverse();
      for (const k of Object.keys(doc)) delete doc[k];
      Object.assign(doc, Object.fromEntries(entries));
    });
    expect(faultOf(row('v1', 1, '2026-04-01', { valuesJson: reversed }))).toBe('ok');
  });

  it('refuses a document that relies on code defaults', () => {
    const noDay = seedWith((doc) => delete (doc['calendar'] as Record<string, unknown>)['firstReviewDay']);
    const noVersion = seedWith((doc) => delete doc['schemaVersion']);
    expect(faultOf(row('v1', 1, '2026-04-01', { valuesJson: noDay }))).toBe('company_settings_incomplete');
    expect(faultOf(row('v1', 1, '2026-04-01', { valuesJson: noVersion }))).toBe('company_settings_incomplete');
    expect(faultOf(row('v1', 1, '2026-04-01', { valuesJson: '{}' }))).toBe('company_settings_incomplete');
    const padded = seedWith((doc) => ((doc['ratingScaleLabels'] as Record<string, unknown>)['3'] = ' Meets expectations '));
    expect(faultOf(row('v1', 1, '2026-04-01', { valuesJson: padded }))).toBe('company_settings_incomplete');
  });

  it('refuses a document the schema or its cross-checks reject', () => {
    const extra = seedWith((doc) => (doc['holidays'] = []));
    const outOfRange = seedWith((doc) => ((doc['calendar'] as Record<string, unknown>)['midYearEndMonth'] = 9));
    const sameLabels = seedWith((doc) => ((doc['ratingScaleLabels'] as Record<string, unknown>)['4'] = 'meets EXPECTATIONS'));
    const v2Doc = seedWith((doc) => (doc['schemaVersion'] = 2));
    for (const valuesJson of [extra, outOfRange, sameLabels, v2Doc]) {
      expect(faultOf(row('v1', 1, '2026-04-01', { valuesJson }))).toBe('company_settings_invalid');
    }
    expect(faultOf(row('v1', 1, '2026-04-01', { valuesJson: '{"calendar":' }))).toBe('company_settings_json');
  });

  it('refuses a row it cannot place or read', () => {
    expect(faultOf(row('v1', 1, '2026-04-01', { schemaVersion: 2 }))).toBe('company_settings_schema_version');
    expect(faultOf(row('v1', 1, null))).toBe('company_settings_effective_date');
    expect(faultOf(row('v1', 1, '2026-02-30'))).toBe('company_settings_effective_date');
    expect(faultOf(row('v1', 1, '2026-04-01', { state: 'pending_approval' }))).toBe('company_settings_not_approved');
  });
});
