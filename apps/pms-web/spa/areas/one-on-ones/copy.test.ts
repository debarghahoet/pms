// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ONE_ON_ONES } from './copy.ts';

describe("the 1:1s' counted words", () => {
  it('names only what is open on a meeting, never a zero, and says "Nothing open" when both counts are zero', () => {
    const words = ONE_ON_ONES.list;
    expect(words.openItems(0, 1)).toBe('1 action item');
    expect(words.openItems(1, 0)).toBe('1 talking point');
    expect(words.openItems(2, 3)).toBe('2 talking points, 3 action items');
    expect(words.openItems(0, 0)).toBe(words.nothingOpen);
    expect(words.openItems(2, 0)).not.toMatch(/\b0\b/);
  });

  it('says what moves to the next meeting without a zero, with the verb agreeing', () => {
    const { carry } = ONE_ON_ONES.completeDialog;
    expect(carry(2, 1, null)).toBe('2 unfinished talking points and 1 open action item move to the next meeting in the series.');
    expect(carry(0, 1, '9 Dec')).toBe('1 open action item moves to the next meeting in the series, on 9 Dec.');
    expect(carry(3, 0, null)).toBe('3 unfinished talking points move to the next meeting in the series.');
  });

  it('says plainly what is missing under the tile when the 30 days before held none', () => {
    expect(ONE_ON_ONES.tiles.noEarlier).toBe('None held in the 30 days before');
  });
});
