// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { HOME_PAGE } from '../areas/home/copy.ts';
import { PERSON, TEAM } from '../areas/team/copy.ts';
import { periodLine, periodState, quarterName } from './period.ts';

describe('a quarter against today', () => {
  it('is past, current or future by its key', () => {
    expect([periodState('2026-Q1', '2026-Q4'), periodState('2026-Q4', '2026-Q4'), periodState('2027-Q1', '2026-Q4')]).toEqual(['past', 'current', 'future']);
    expect(quarterName('2026-Q1')).toBe('Q1 2026');
  });

  it('says a closed quarter in the past tense, the running one as before, and a later one has not started', () => {
    const words = { current: 'No progress recorded yet.', past: (q: string) => `No goal progress was recorded in ${q}.` };
    expect(periodLine('past', 'Q1 2026', words)).toBe('No goal progress was recorded in Q1 2026.');
    expect(periodLine('current', 'Q4 2026', words)).toBe('No progress recorded yet.');
    expect(periodLine('future', 'Q1 2027', words)).toBe('Q1 2027 has not started.');
  });

  it('never says "yet" or "this quarter" for a closed quarter, on Home, My team or a person page', () => {
    const q = 'Q1 2026';
    const lines = [
      HOME_PAGE.progress.empty('past', q),
      HOME_PAGE.cycle.empty('past', q),
      HOME_PAGE.byMonth.empty('past', q),
      HOME_PAGE.kpis.noGoals('past', q),
      HOME_PAGE.kpis.noTargets('past', q),
      TEAM.progress.empty('past', q),
      TEAM.standing.empty('past', q),
      TEAM.kpi.noGoals('past', q),
      TEAM.kpi.noTargets('past', q),
      PERSON.cards.goals.empty('past', q),
      PERSON.cards.targets.empty('past', q),
    ];
    for (const line of lines) {
      expect(line, line).toContain(q);
      expect(line, line).not.toMatch(/\byet\b|this quarter/i);
    }
    expect(HOME_PAGE.progress.empty('past', q)).toBe('No goal progress was recorded in Q1 2026.');
  });
});
