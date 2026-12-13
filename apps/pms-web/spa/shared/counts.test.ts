// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { countedList, plural } from './counts.ts';

describe('counted words', () => {
  it('agrees the noun with its count', () => {
    expect(plural(1, 'action item', 'action items')).toBe('1 action item');
    expect(plural(2, 'action item', 'action items')).toBe('2 action items');
  });

  it('leaves out what there is none of, and says nothing of a list of zeros', () => {
    const parts = (points: number, actions: number) => [[points, 'talking point', 'talking points'], [actions, 'action item', 'action items']] as const;
    expect(countedList(parts(0, 1))).toBe('1 action item');
    expect(countedList(parts(1, 0))).toBe('1 talking point');
    expect(countedList(parts(2, 1))).toBe('2 talking points, 1 action item');
    expect(countedList(parts(2, 3), ' and ')).toBe('2 talking points and 3 action items');
    expect(countedList(parts(0, 0))).toBeNull();
  });
});
