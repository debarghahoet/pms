// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { changeText, legendChange } from '../../_kit/seriesChange.ts';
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
  it("carries how far the line moved over the weeks shown, never its mean and never the figure the first tile shows (rule 5.3)", () => {
    // the tile says where average progress stands (60); the legend says it rose 20 points since the first week
    expect(legendChange([40, null, 50, 60], ['1 Oct', '8 Oct', '15 Oct', '22 Oct'])).toEqual({ total: '+20 pts since 1 Oct' });
    expect(changeText({ change: -3, since: '1 Oct' })).toBe('-3 pts since 1 Oct');
    expect(legendChange([null, null], ['1 Oct', '8 Oct'])).toEqual({});
    expect(JSON.stringify(GOALS.chart)).not.toMatch(/average|vs last week/);
  });
});
