// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { seriesAverage } from '../model.ts';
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
    expect(GOALS.chart.empty).toBe('Weekly progress shows up after the first goal update.');
    expect(GOALS.chart.empty).not.toMatch(/No weekly history/);
  });
});

describe('the weekly chart legend', () => {
  it('carries the series\' total, its average over the weeks shown, never the figure the first tile shows (rule 5.3) and never "No change"', () => {
    expect(GOALS.chart.average(54)).toBe('54% average');
    expect(seriesAverage([40, null, 50, 60])).toBe(50);
    expect(seriesAverage([null, null])).toBeNull();
    expect(JSON.stringify(GOALS.chart)).not.toMatch(/No change|vs last week/);
  });
});
