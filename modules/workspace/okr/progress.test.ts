// The goals arithmetic on its own: quarters, a key result's progress and an objective's roll-up.
import { describe, expect, it } from 'vitest';
import { computeProgress, keyResultProgress, parsePeriod, periodOf, shiftPeriod } from './progress.ts';

describe('quarters', () => {
  it('name the calendar quarter of a date, with its first and last day', () => {
    expect(periodOf('2026-12-09')).toEqual({ key: '2026-Q4', from: '2026-10-01', to: '2026-12-31' });
    expect(periodOf('2027-03-31')).toEqual({ key: '2027-Q1', from: '2027-01-01', to: '2027-03-31' });
    expect(periodOf('2027-06-30').to).toBe('2027-06-30');
    expect(periodOf('2027-07-01').key).toBe('2027-Q3');
  });
  it('step across year ends and refuse a key that is not one', () => {
    expect(shiftPeriod('2026-Q4', 1)?.key).toBe('2027-Q1');
    expect(shiftPeriod('2026-Q1', -1)?.key).toBe('2025-Q4');
    expect(shiftPeriod('2026-Q2', -3)?.key).toBe('2025-Q3');
    expect(parsePeriod('2026-Q5')).toBeNull();
    expect(parsePeriod('FY26')).toBeNull();
  });
});

describe('a key result’s progress', () => {
  it('is where the current value sits between start and target, clamped to 0 to 100', () => {
    expect(keyResultProgress({ metric: 'number', start: 0, target: 200_000, current: 50_000 })).toBe(25);
    expect(keyResultProgress({ metric: 'number', start: 0, target: 100, current: 250 })).toBe(100);
    expect(keyResultProgress({ metric: 'number', start: 10_000, target: 5000, current: 7500 })).toBe(50); // a target below the start
    expect(keyResultProgress({ metric: 'number', start: 0, target: 100, current: -5 })).toBe(0);
  });
  it('is 0 or 100 for a yes/no milestone, and for a target equal to the start', () => {
    expect(keyResultProgress({ metric: 'boolean', start: 0, target: 1000, current: 0 })).toBe(0);
    expect(keyResultProgress({ metric: 'boolean', start: 0, target: 1000, current: 1000 })).toBe(100);
    expect(keyResultProgress({ metric: 'number', start: 5, target: 5, current: 5 })).toBe(100);
    expect(keyResultProgress({ metric: 'number', start: 5, target: 5, current: 4 })).toBe(0);
  });
});

describe('an objective’s progress', () => {
  const objective = (id: string, parentId: string | null = null, state = 'active') => ({ id, parentId, state });
  const kr = (objectiveId: string, current: number, weight = 1000) => ({ objectiveId, metric: 'number', start: 0, target: 100, current, weight });

  it('is the weighted mean of its key results', () => {
    const got = computeProgress([objective('a')], [kr('a', 100, 3000), kr('a', 0, 1000)]);
    expect(got.get('a')).toBe(75);
  });
  it('is the mean of its aligned children with no key results, leaving out drafts and cancelled ones', () => {
    const got = computeProgress(
      [objective('p'), objective('c1', 'p'), objective('c2', 'p'), objective('c3', 'p', 'draft'), objective('c4', 'p', 'cancelled')],
      [kr('c1', 100), kr('c2', 50), kr('c3', 0)],
    );
    expect(got.get('p')).toBe(75);
  });
  it('rolls up through levels, is 0 with nothing under it, and survives a loop in the data', () => {
    const levels = computeProgress([objective('co'), objective('de', 'co'), objective('in', 'de'), objective('empty')], [kr('in', 40)]);
    expect([levels.get('co'), levels.get('de'), levels.get('in'), levels.get('empty')]).toEqual([40, 40, 40, 0]);
    expect(computeProgress([objective('x', 'y'), objective('y', 'x')], []).get('x')).toBe(0);
  });
});
