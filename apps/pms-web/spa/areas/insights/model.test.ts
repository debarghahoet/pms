// The insights page's pure helpers: the URL, the sort, the people behind a figure and the CSV.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { csvCell, insightsCsv, insightsHref, insightsSearch, peopleBehind, sortItems } from './model.ts';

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

describe('the URL', () => {
  it('keeps only keys it knows, and never two overlays', () => {
    expect(insightsSearch({ tab: 'people', sort: 'goals', dir: 'desc', figure: 'goals_stale', person: 'x', nonsense: 1 })).toEqual({
      tab: 'people',
      department: undefined,
      sort: 'goals',
      dir: 'desc',
      figure: 'goals_stale',
      person: undefined,
    });
    expect(insightsSearch({ tab: 'nope', figure: 'nope', person: 'p' })).toMatchObject({ tab: undefined, figure: undefined, person: 'p' });
  });

  it('drops a department that is not an id, which the API would only refuse', () => {
    const id = '0f1e2d3c-4b5a-4968-8776-655443322110';
    expect(insightsSearch({ department: id }).department).toBe(id);
    expect(insightsSearch({ department: 'tech' }).department).toBeUndefined();
    expect(insightsSearch({ department: '' }).department).toBeUndefined();
  });

  it('writes a link with the keys that are set', () => {
    expect(insightsHref({ tab: 'people', sort: 'goals' }, { figure: 'goals_stale' })).toBe('/insights?tab=people&sort=goals&figure=goals_stale');
    expect(insightsHref({}, {})).toBe('/insights');
  });
});

describe('sorting', () => {
  const items = [person(1, 'B', { alignedPercent: 50 }), person(2, 'A', { alignedPercent: null }), person(3, 'C', { alignedPercent: 80 }), person(4, 'D', { alignedPercent: 50 })];

  it('puts people with no value last whichever way it goes, and breaks ties by name', () => {
    expect(sortItems(items, 'aligned', 'asc').map((i) => i.person.displayName)).toEqual(['B', 'D', 'C', 'A']);
    expect(sortItems(items, 'aligned', 'desc').map((i) => i.person.displayName)).toEqual(['C', 'B', 'D', 'A']);
    expect(sortItems(items).map((i) => i.person.displayName)).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('the people behind a figure', () => {
  it('lists those with records, most first', () => {
    const items = [person(1, 'A', { goalsStale: 1 }), person(2, 'B', { goalsStale: 3 }), person(3, 'C')];
    expect(peopleBehind(items, 'goals_stale').map((e) => [e.item.person.displayName, e.count])).toEqual([['B', 3], ['A', 1]]);
    expect(peopleBehind(items, 'meetings_none').map((e) => e.item.person.displayName)).toEqual(['A', 'B', 'C']);
    expect(peopleBehind([person(1, 'A', { goals: 3, goalsAligned: 1 })], 'goals_unaligned')[0]?.count).toBe(2);
  });
});

describe('the CSV', () => {
  it('keeps a formula as text and quotes what needs it', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('a, "b"')).toBe('"a, ""b"""');
    expect(csvCell(-1)).toBe('-1'); // a number is a number
    expect(csvCell(null)).toBe('');
  });

  it('has a header and a line for each person', () => {
    const lines = insightsCsv([person(1, 'A')]).slice(1).trimEnd().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('A,,,0,0,0,0,,0,0,,0,,0,0,');
  });
});
