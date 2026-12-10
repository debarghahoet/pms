// The people behind a figure.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { peopleBehind } from './figures.ts';

const person = (n: number, name: string, more: Partial<WsInsightsPerson> = {}): WsInsightsPerson => ({
  person: { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, displayName: name, designation: null, department: null },
  goals: 0,
  goalsOnTrack: 0,
  goalsAtRisk: 0,
  goalsOffTrack: 0,
  goalsStale: 0,
  goalsAligned: 0,
  goalsAwaitingApproval: 0,
  alignedPercent: null,
  targets: 0,
  targetsBehind: 0,
  targetAchievement: null,
  oneOnOnesHeld: 0,
  lastOneOnOneOn: null,
  feedbackPending: 0,
  feedbackResponded: 0,
  feedbackReceived: 0,
  feedbackGiven: 0,
  reviewStage: null,
  ...more,
});

describe('the people behind a figure', () => {
  it('lists those with records, most first', () => {
    const items = [person(1, 'A', { goalsStale: 1 }), person(2, 'B', { goalsStale: 3 }), person(3, 'C')];
    expect(peopleBehind(items, 'goals_stale').map((e) => [e.item.person.displayName, e.count])).toEqual([['B', 3], ['A', 1]]);
    expect(peopleBehind(items, 'meetings_none').map((e) => e.item.person.displayName)).toEqual(['A', 'B', 'C']);
    expect(peopleBehind([person(1, 'A', { goals: 3, goalsAligned: 1 })], 'goals_unaligned')[0]?.count).toBe(2);
  });
});

describe('a share of some that is none', () => {
  it('reads "0 of 21", never "0%"', async () => {
    const { shareOrOutOf } = await import('./format.ts');
    expect(shareOrOutOf(0, 21)).toBe('0 of 21');
    expect(shareOrOutOf(40, 21)).toBe('40%');
    expect(shareOrOutOf(null, 0)).toBe('—');
  });
});
