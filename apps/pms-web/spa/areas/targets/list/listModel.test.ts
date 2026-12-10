// The list screen's pure parts: the status filter, the headline figures, the header's one action and the empty copy.
import { describe, expect, it } from 'vitest';
import { TARGETS } from '../copy.ts';
import { target } from '../testTarget.ts';
import { emptyAction, emptyCopy, headerAction, headline, matchesPace } from './listModel.ts';

describe('status and figures', () => {
  it('a status filter picks on track, behind or due', () => {
    expect(matchesPace(target({ pace: 'on_pace' }), 'on_track')).toBe(true);
    expect(matchesPace(target({ pace: 'behind' }), 'on_track')).toBe(false);
    expect(matchesPace(target({ entryDue: true }), 'due')).toBe(true);
    expect(matchesPace(target({}), undefined)).toBe(true);
  });
  it('counts the headline figures and caps each achievement at 100 for the average', () => {
    const figures = headline([target({ pace: 'ahead', achievementPercent: 300, elapsedPercent: 50 }), target({ pace: 'behind', achievementPercent: 20, elapsedPercent: 50, entryDue: true }), target({ pace: 'on_pace', achievementPercent: 60, elapsedPercent: 20 })]);
    expect(figures).toEqual({ total: 3, onTrack: 2, behind: 1, due: 1, averageAchievement: 60, averageElapsed: 40 });
    expect(headline([]).averageAchievement).toBe(0);
  });
});

describe('the one primary action', () => {
  it('is add entry on my current targets, only while one can take an entry', () => {
    const mine = { team: false, scope: 'current' } as const;
    expect(headerAction({ ...mine, enterable: 2 })).toBe('addEntry');
    expect(headerAction({ ...mine, enterable: 0 })).toBeNull();
    expect(headerAction({ ...mine, scope: 'past', enterable: 2 })).toBeNull();
  });

  it('is set target on the team view in every state: listed, empty, past or archived', () => {
    for (const scope of ['current', 'past', 'archived'] as const) expect(headerAction({ team: true, scope, enterable: 0 })).toBe('setTarget');
  });

  it('is never repeated as a button in the empty card: the team view has none, and a manager points from their own list to the team', () => {
    for (const scope of ['current', 'past', 'archived'] as const) expect(emptyAction({ team: true, scope, manager: true })).toBeNull();
    expect(emptyAction({ team: false, scope: 'current', manager: true })).toBe('openTeam');
    expect(emptyAction({ team: false, scope: 'current', manager: false })).toBeNull();
    expect(emptyAction({ team: false, scope: 'past', manager: true })).toBeNull();
  });
});

describe('emptyCopy', () => {
  it('says what belongs in each list in one sentence', () => {
    expect(emptyCopy({ team: false, scope: 'current' })).toBe(TARGETS.mine.empty.current);
    expect(emptyCopy({ team: true, scope: 'current' })).toBe(TARGETS.team.empty.current);
    expect(emptyCopy({ team: false, scope: 'past' })).toBe(TARGETS.mine.empty.past);
    expect(emptyCopy({ team: true, scope: 'archived' })).toBe(TARGETS.team.empty.archived);
    for (const text of [TARGETS.mine.empty.current, TARGETS.mine.empty.past, TARGETS.mine.empty.archived, TARGETS.team.empty.current, TARGETS.team.empty.past, TARGETS.team.empty.archived, TARGETS.noMatch.message]) {
      expect(text.match(/[.!?]/g)).toHaveLength(1);
    }
  });
});
