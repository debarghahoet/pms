// The order of the people table.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { sortItems } from './sort.ts';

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

describe('sorting', () => {
  const items = [person(1, 'B', { alignedPercent: 50 }), person(2, 'A', { alignedPercent: null }), person(3, 'C', { alignedPercent: 80 }), person(4, 'D', { alignedPercent: 50 })];

  it('puts people with no value last whichever way it goes, and breaks ties by name', () => {
    expect(sortItems(items, 'aligned', 'asc').map((i) => i.person.displayName)).toEqual(['B', 'D', 'C', 'A']);
    expect(sortItems(items, 'aligned', 'desc').map((i) => i.person.displayName)).toEqual(['C', 'B', 'D', 'A']);
    expect(sortItems(items).map((i) => i.person.displayName)).toEqual(['A', 'B', 'C', 'D']);
  });
});
