import { describe, expect, it } from 'vitest';
import { MetricActual, MetricActualBody, Pod, PodBody, SCORECARD_ENDPOINTS } from './scorecards.ts';

const PERSON = '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b';
const DEPARTMENT = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const POD = '5d6e7f80-9a1b-4c2d-8e3f-4a5b6c7d8e9f';

describe("a pod manager's entry (API-165)", () => {
  const entry = { values: { ad_spend: '125000.50', revenue: '400000', ads_produced: '12' }, ads: [{ spend: '5000', revenue: '21000.125' }] };

  it('takes decimals by metric key, with the per-ad rows winner ads needs', () => {
    expect(MetricActualBody.parse(entry)).toEqual(entry);
    expect(MetricActualBody.parse({ values: { ads_produced: '0' }, ads: [] }).ads).toEqual([]);
    expect(MetricActualBody.parse({ values: {} }).ads).toBeUndefined();
  });

  it('refuses floats, negatives, a fourth decimal place and keys that are not metric keys', () => {
    for (const value of [125000.5, '-1', '1.2345', '1e6', '']) expect(MetricActualBody.safeParse({ values: { ad_spend: value } }).success, String(value)).toBe(false);
    expect(MetricActualBody.safeParse({ values: { 'Ad Spend': '1' } }).success).toBe(false);
  });

  it('answers with the current row, seq as its version', () => {
    const row = { personId: PERSON, weekOn: '2027-01-04', seq: 1, source: 'entry', values: entry.values, ads: null, correctionReasonCode: null, createdAt: '2027-01-11T05:30:00.000Z' };
    expect(MetricActual.safeParse(row).success).toBe(true);
    expect(MetricActual.safeParse({ ...row, source: 'csv' }).success).toBe(false);
  });

  it('names the person and the week in the path', () => {
    const params = SCORECARD_ENDPOINTS['API-165'].params;
    expect(params.safeParse({ personId: PERSON, weekOn: '2027-01-04' }).success).toBe(true);
    expect(params.safeParse({ personId: PERSON, weekOn: '4 Jan 2027' }).success).toBe(false);
  });
});

describe("the programme owner's pods (API-166)", () => {
  it('takes a name and the unit the pod sits under; archiving is optional', () => {
    expect(PodBody.safeParse({ name: 'Pod 1', parentId: DEPARTMENT }).success).toBe(true);
    expect(PodBody.safeParse({ name: 'Pod 1', parentId: DEPARTMENT, archived: true }).success).toBe(true);
    expect(PodBody.safeParse({ name: '  ', parentId: DEPARTMENT }).success).toBe(false);
    expect(PodBody.safeParse({ name: 'Pod 1' }).success).toBe(false);
    expect(PodBody.safeParse({ name: 'x'.repeat(121), parentId: DEPARTMENT }).success).toBe(false);
  });

  it('answers with the pod and its version, which the next save sends as If-Match', () => {
    const unversioned = { id: POD, name: 'Pod 1', parentId: DEPARTMENT, archived: false };
    expect(Pod.safeParse({ ...unversioned, version: 1 }).success).toBe(true);
    expect(Pod.safeParse(unversioned).success).toBe(false);
  });
});
