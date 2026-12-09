// The periods a target can cover.
import { describe, expect, it } from 'vitest';
import { periodIsValid, periodPresets } from './periods.ts';

describe('periodPresets', () => {
  it('names this month, next month and this quarter, with their first and last days', () => {
    expect(periodPresets('2026-12-09')).toEqual([
      { key: 'month', label: 'December 2026', from: '2026-12-01', to: '2026-12-31' },
      { key: 'nextMonth', label: 'January 2027', from: '2027-01-01', to: '2027-01-31' },
      { key: 'quarter', label: 'October to December 2026', from: '2026-10-01', to: '2026-12-31' },
    ]);
    expect(periodPresets('2027-02-10')[0]).toMatchObject({ to: '2027-02-28' });
    expect(periodPresets('2028-02-10')[0]).toMatchObject({ to: '2028-02-29' });
  });
  it('accepts a period in order of at most 400 days', () => {
    expect(periodIsValid('2026-12-01', '2026-12-31')).toBe(true);
    expect(periodIsValid('2026-12-31', '2026-12-01')).toBe(false);
    expect(periodIsValid('2026-01-01', '2027-12-31')).toBe(false);
    expect(periodIsValid('2026-02-30', '2026-03-01')).toBe(false);
  });
});
