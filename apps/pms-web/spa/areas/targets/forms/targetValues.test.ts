// The target form's values: its defaults, what it checks before sending, and the body it sends.
import type { WsTarget } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { TARGETS } from '../copy.ts';
import { bodyOf, checkValues, MAX_TARGET_UNITS, newValues, valuesOf } from './targetValues.ts';

const valid = { ...newValues('2026-12-09'), metricName: 'Calls made', targetValue: 2500 };

describe('newValues', () => {
  it('starts on this month, as a number where higher is better and entries are summed daily', () => {
    expect(newValues('2026-12-09')).toMatchObject({
      unit: 'number',
      direction: 'higher',
      aggregation: 'sum',
      cadence: 'daily',
      period: 'month',
      periodFrom: '2026-12-01',
      periodTo: '2026-12-31',
      targetValue: null,
    });
  });
});

describe('checkValues', () => {
  it('finds nothing wrong with a named metric, a target above zero and a real period', () => {
    expect(checkValues(valid)).toEqual({});
  });

  it('names each field that is wrong, in its own words', () => {
    const errors = checkValues({ ...valid, metricName: '  ', targetValue: 0, periodLabel: '', periodFrom: '2026-12-31', periodTo: '2026-12-01' });
    expect(errors).toEqual({ metric: TARGETS.form.errors.metric, target: TARGETS.form.errors.target, label: TARGETS.form.errors.label, dates: TARGETS.form.errors.dates });
  });

  it('refuses a missing or oversized target, and a metric over 120 characters', () => {
    expect(checkValues({ ...valid, targetValue: null }).target).toBe(TARGETS.form.errors.target);
    expect(checkValues({ ...valid, targetValue: MAX_TARGET_UNITS + 1 }).target).toBe(TARGETS.form.errors.target);
    expect(checkValues({ ...valid, metricName: 'x'.repeat(121) }).metric).toBe(TARGETS.form.errors.metric);
  });
});

describe('bodyOf', () => {
  it('trims the words and sends the target in thousandths', () => {
    expect(bodyOf({ ...valid, metricName: ' Calls made ', periodLabel: ' December 2026 ', targetValue: 2500.5 })).toMatchObject({ metricName: 'Calls made', periodLabel: 'December 2026', targetValue: 2_500_500 });
  });
});

describe('valuesOf', () => {
  it('shows an existing target with its period as dates of its own and its target in whole units', () => {
    const target = { metricName: 'Leads', unit: 'currency', direction: 'lower', aggregation: 'average', cadence: 'weekly', periodLabel: 'Q4', periodFrom: '2026-10-01', periodTo: '2026-12-31', targetValue: 5_000_000 } as WsTarget;
    expect(valuesOf(target)).toMatchObject({ period: 'custom', targetValue: 5000, unit: 'currency', cadence: 'weekly' });
  });
});
