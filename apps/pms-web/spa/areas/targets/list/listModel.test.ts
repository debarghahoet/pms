// The list screen's pure parts: the status filter, the headline figures, the header's one action and the empty copy.
import { describe, expect, it } from 'vitest';
import { TARGETS } from '../copy.ts';
import { target } from '../testTarget.ts';
import { commonPeriod, differsFrom, emptyAction, emptyCopy, headerAction, headline, matchesPace } from './listModel.ts';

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
    const mine = { team: false, scope: 'current', hasTargets: true } as const;
    expect(headerAction({ ...mine, enterable: 2 })).toBe('addEntry');
    expect(headerAction({ ...mine, enterable: 0 })).toBeNull();
    expect(headerAction({ ...mine, scope: 'past', enterable: 2 })).toBeNull();
  });

  it('is set target on the team view, in the header once there is something listed or the scope is not current', () => {
    expect(headerAction({ team: true, scope: 'current', hasTargets: true, enterable: 0 })).toBe('setTarget');
    expect(headerAction({ team: true, scope: 'current', hasTargets: false, enterable: 0 })).toBeNull();
    expect(headerAction({ team: true, scope: 'archived', hasTargets: false, enterable: 0 })).toBe('setTarget');
  });

  it('moves into the empty state when the header has none, and is never in both', () => {
    for (const team of [false, true]) {
      for (const scope of ['current', 'past', 'archived'] as const) {
        for (const manager of [false, true]) {
          const inHeader = headerAction({ team, scope, hasTargets: false, enterable: 0 }) !== null;
          const inEmpty = emptyAction({ team, scope, manager }) !== null;
          expect(inHeader && inEmpty).toBe(false);
        }
      }
    }
    expect(emptyAction({ team: true, scope: 'current', manager: true })).toBe('setTarget');
    expect(emptyAction({ team: false, scope: 'current', manager: true })).toBe('openTeam');
    expect(emptyAction({ team: false, scope: 'current', manager: false })).toBeNull();
    expect(emptyAction({ team: true, scope: 'past', manager: true })).toBeNull();
  });
});

describe('emptyCopy', () => {
  it('says what belongs in each list, and tells a manager about the team view', () => {
    const person = { admin: false, manager: false };
    expect(emptyCopy({ team: false, scope: 'current', ...person }).body).toBe(TARGETS.mine.empty.body);
    expect(emptyCopy({ team: false, scope: 'current', admin: false, manager: true }).body).toBe(TARGETS.mine.empty.bodyForManager);
    expect(emptyCopy({ team: true, scope: 'current', admin: true, manager: true }).body).toBe(TARGETS.team.empty.admin);
    expect(emptyCopy({ team: true, scope: 'current', admin: false, manager: true }).body).toBe(TARGETS.team.empty.body);
    expect(emptyCopy({ team: false, scope: 'past', ...person })).toEqual(TARGETS.mine.empty.past);
    expect(emptyCopy({ team: true, scope: 'archived', admin: true, manager: true })).toEqual(TARGETS.team.empty.archived);
  });
});

describe('the period the toolbar states', () => {
  const dec = { periodLabel: 'December 2026', periodFrom: '2026-12-01', periodTo: '2026-12-31' };
  const quarter = { periodLabel: 'Q4 2026', periodFrom: '2026-10-01', periodTo: '2026-12-31' };
  it('is the one most targets share, and a card says its own only when it differs', () => {
    const common = commonPeriod([dec, quarter, dec]);
    expect(common?.label).toBe('December 2026');
    expect(differsFrom(dec, common)).toBe(false);
    expect(differsFrom(quarter, common)).toBe(true);
  });
  it('takes the first on a tie, treats two periods with one name but other days as different, and is none for no targets', () => {
    expect(commonPeriod([quarter, dec])?.label).toBe('Q4 2026');
    expect(differsFrom({ ...dec, periodTo: '2026-12-30' }, commonPeriod([dec]))).toBe(true);
    expect(commonPeriod([])).toBeNull();
    expect(differsFrom(dec, null)).toBe(true);
  });
});
