// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { changeText, legendChange, seriesChange } from './seriesChange.ts';

const WEEKS = ['1 Oct', '8 Oct', '15 Oct', '22 Oct'];

describe("a progress chart's legend", () => {
  it('says how far the line moved from its first point to its latest, never its mean', () => {
    // a cumulative line that rose from 10 to 41 averages 24, a figure that is neither where it stands nor how it moved
    expect(seriesChange([10, 20, 30, 41], WEEKS)).toEqual({ change: 31, since: '1 Oct' });
    expect(legendChange([10, 20, 30, 41], WEEKS)).toEqual({ total: '+31 pts since 1 Oct' });
  });

  it('counts from the first week the line has a point, and says a fall with its sign and no change in words', () => {
    expect(legendChange([null, 50, 44, 45], WEEKS)).toEqual({ total: '-5 pts since 8 Oct' });
    expect(legendChange([30, 30, null, 30], WEEKS)).toEqual({ total: 'No change since 1 Oct' });
    expect(changeText({ change: 1, since: 'Jul' })).toBe('+1 pts since Jul');
  });

  it('has nothing to say of a line with fewer than two points', () => {
    expect(legendChange([null, null, null, null], WEEKS)).toEqual({});
    expect(legendChange([null, null, 40, null], WEEKS)).toEqual({});
    expect(legendChange([], [])).toEqual({});
  });

  it('is never the tile\'s figure: the latest point alone is not a change', () => {
    expect(seriesChange([52], ['1 Oct'])).toBeNull();
  });
});
