import { describe, expect, it } from 'vitest';
import { goalsOf } from './context.ts';

const row = (id: string, weight: number, current: number) => ({ id, title: `Goal ${id}`, status: 'on_track', weight, kr_id: `${id}-kr`, start_value: 0, target_value: 100000, current_value: current, kr_weight: 1000 });

describe("a review's goals", () => {
  it("keeps a goal's weight as the share of its quarter when the goals are of one quarter", () => {
    const { objectives, averageProgress } = goalsOf([row('a', 60, 40000), row('b', 40, 90000)]);
    expect(objectives.map((o) => o.weight)).toEqual([60, 40]);
    expect(averageProgress).toBe(60); // 0.6 * 40 + 0.4 * 90
  });

  it("shows each goal's share of the whole when the period holds two quarters' goals, so no two read 100% of goals", () => {
    // a half-year: one goal that was all of its quarter's weight, and two that split the next quarter's
    const { objectives, averageProgress } = goalsOf([row('q3', 100, 50000), row('q4a', 60, 70000), row('q4b', 40, 20000)]);
    expect(objectives.map((o) => o.weight)).toEqual([50, 30, 20]);
    expect(objectives.reduce((sum, o) => sum + o.weight, 0)).toBe(100);
    expect(averageProgress).toBe(Math.round((0.5 * 50 + 0.3 * 70 + 0.2 * 20)));
  });

  it('adds the shares to exactly 100 when rounding each on its own would give 101', () => {
    // 100 + 50 + 50 + 17 + 83 over 3 quarters = 300 weight: 33.33 + 16.67 + 16.67 + 5.67 + 27.67, which plain rounding reads as 33, 17, 17, 6, 28 = 101
    const { objectives } = goalsOf([row('a', 100, 10000), row('b', 50, 10000), row('c', 50, 10000), row('d', 17, 10000), row('e', 83, 10000)]);
    expect(objectives.reduce((sum, o) => sum + o.weight, 0)).toBe(100);
    expect(objectives.map((o) => o.weight)).toEqual([33, 17, 17, 6, 27]); // the leftover goes to the largest remainders, not to the last
  });
});
