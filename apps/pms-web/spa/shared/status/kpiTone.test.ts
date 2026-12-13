import { describe, expect, it } from 'vitest';
import { averageTone, countTone, elapsedPercent, glyphTone } from './kpiTone.ts';

describe('KPI value tone', () => {
  it('colours a count by the family of its state, and a waiting count purple', () => {
    expect(countTone('on_track', 3)).toBe('positive');
    expect(countTone('ahead', 1)).toBe('positive');
    expect(countTone('at_risk', 2)).toBe('warning');
    expect(countTone('behind', 2)).toBe('warning');
    expect(countTone('entry_due', 1)).toBe('warning');
    expect(countTone('waiting', 3)).toBe('waiting');
    expect(countTone('off_track', 1)).toBe('danger');
    expect(countTone('overdue', 4)).toBe('danger');
  });

  it('leaves neutral counts, a count of 0 and a missing count in the neutral ink', () => {
    expect(countTone('neutral', 9)).toBeUndefined();
    expect(countTone('overdue', 0)).toBeUndefined();
    expect(countTone('waiting', null)).toBeUndefined();
    expect(countTone('on_track', undefined)).toBeUndefined();
  });

  it('judges an average against the share of the period gone: green within 10 points or ahead, amber to 25 behind, red beyond', () => {
    expect(averageTone(60, 50)).toBe('positive');
    expect(averageTone(40, 50)).toBe('positive');
    expect(averageTone(39, 50)).toBe('warning');
    expect(averageTone(25, 50)).toBe('warning');
    expect(averageTone(24, 50)).toBe('danger');
  });

  it('leaves an average neutral before its period starts, with no value, or at 0', () => {
    expect(averageTone(50, null)).toBeUndefined();
    expect(averageTone(null, 50)).toBeUndefined();
    expect(averageTone(0, 50)).toBeUndefined();
    expect(elapsedPercent('2027-01-01', '2027-03-31', '2026-12-10')).toBeNull();
  });

  it('counts the share of a period gone from its dates, day by day', () => {
    expect(elapsedPercent('2026-10-01', '2026-12-31', '2026-12-10')).toBe(Math.round((71 * 100) / 92));
    expect(elapsedPercent('2026-10-01', '2026-12-31', '2027-02-01')).toBe(100);
  });
});

describe('list glyph tone (O-16)', () => {
  it('is muted for every state but due (amber) and overdue (red), and for a zero', () => {
    for (const state of ['waiting', 'at_risk', 'behind', 'off_track', 'on_track', 'neutral'] as const) expect(glyphTone(state, 3), state).toBeUndefined();
    expect(glyphTone('entry_due', 2)).toBe('warning');
    expect(glyphTone('overdue', 2)).toBe('danger');
    expect(glyphTone('overdue', 0)).toBeUndefined();
  });
});
