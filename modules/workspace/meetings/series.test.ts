import { describe, expect, it } from 'vitest';
import type { IsoDate } from '@pms/platform/time';
import { addMonths, nextOccurrence } from './series.ts';

const d = (s: string): IsoDate => s as IsoDate;

describe('a series rhythm', () => {
  it('adds calendar months, keeping the day or the last day of a shorter month', () => {
    expect(addMonths(d('2026-12-09'), 1)).toBe('2027-01-09');
    expect(addMonths(d('2026-01-31'), 1)).toBe('2026-02-28');
    expect(addMonths(d('2028-01-31'), 1)).toBe('2028-02-29');
    expect(addMonths(d('2026-11-30'), 3)).toBe('2027-02-28');
    expect(addMonths(d('2026-12-31'), 12)).toBe('2027-12-31');
  });

  it('steps from the anchor it is given, so a series made at once from one anchor keeps the 31st', () => {
    expect(nextOccurrence(d('2026-01-31'), 'monthly', d('2026-01-31'))).toBe('2026-02-28');
    expect(nextOccurrence(d('2026-01-31'), 'monthly', d('2026-02-28'))).toBe('2026-03-31');
  });

  it('weekly and fortnightly keep their weekday, and skip dates already past', () => {
    expect(nextOccurrence(d('2026-12-09'), 'weekly', d('2026-12-09'))).toBe('2026-12-16');
    expect(nextOccurrence(d('2026-12-09'), 'fortnightly', d('2026-12-09'))).toBe('2026-12-23');
    expect(nextOccurrence(d('2026-11-18'), 'weekly', d('2026-12-09'))).toBe('2026-12-16');
    expect(nextOccurrence(d('2026-11-18'), 'fortnightly', d('2026-12-09'))).toBe('2026-12-16');
  });
});
