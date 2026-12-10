// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { GOALS, type GoalsView } from '../copy.ts';
import { emptyPlan } from './emptyState.ts';

const VIEWS = ['mine', 'drafts', 'team', 'department', 'company', 'alignment'] satisfies GoalsView[];

describe('the empty state of a tab', () => {
  it('is one plain sentence for every tab, and the quarter where the tab has one', () => {
    for (const view of VIEWS) {
      const { title } = emptyPlan(view, 'Q4 2026');
      expect(title, view).toMatch(/^[A-Z][^.]*\.$/);
      if (view !== 'drafts') expect(title, view).toContain('Q4 2026');
    }
  });

  it('offers no button: the header\'s "New goal" is the one way to add a goal (ui-standards 4, Empty card)', () => {
    for (const view of VIEWS) expect(Object.keys(emptyPlan(view, 'Q4 2026')), view).toEqual(['title']);
  });

  it('keeps the one button of a status filter that hides every goal', () => {
    expect(GOALS.empty.status.action).toBe('Show all statuses');
  });
});

describe('the weekly chart with nothing to draw', () => {
  it('says what shows there and when, in the product voice, not a log line', () => {
    expect(GOALS.chart.empty).toBe('Weekly progress shows here once goals have updates.');
    expect(GOALS.chart.empty).not.toMatch(/No weekly history/);
  });
});

describe('the weekly chart legend', () => {
  it('states how far the average moved, never the figure the first tile already shows (rule 5.3)', () => {
    expect(GOALS.chart.change(3)).toBe('+3 pts vs last week');
    expect(GOALS.chart.change(-2)).toBe('−2 pts vs last week');
    expect(GOALS.chart.change(0)).toBe('No change vs last week');
  });
});
