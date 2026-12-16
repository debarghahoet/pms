// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { changeText, legendChange } from '../../_kit/seriesChange.ts';
import { GOALS, type GoalsView } from '../copy.ts';
import { goal, listOf } from '../fixtures.ts';
import { weightShown } from './GoalsCard.tsx';
import { emptyPlan } from './emptyState.ts';

const VIEWS = ['mine', 'drafts', 'team', 'department', 'company', 'alignment'] satisfies GoalsView[];

describe('the empty state of a tab', () => {
  it('is one plain sentence for every tab, and the quarter where the tab has one', () => {
    for (const view of VIEWS) {
      const { title } = emptyPlan(view, 'Q4 2026', 'current');
      expect(title, view).toMatch(/^[A-Z][^.]*\.$/);
      // the running quarter is "this quarter", one form for every tab
      if (view !== 'drafts') expect(title, view).toContain('this quarter yet.');
    }
  });

  it('says what was, not what is yet to come, for a closed quarter, and names the quarter in every state', () => {
    for (const view of VIEWS) {
      for (const state of ['past', 'future'] as const) {
        const { title } = emptyPlan(view, 'Q1 2025', state);
        expect(title, `${view} ${state}`).toContain('Q1 2025');
        if (state === 'past') expect(title, view).not.toMatch(/\byet\b|has no goals|Nothing to align/);
      }
    }
    expect(emptyPlan('mine', 'Q1 2025', 'past').title).toBe('No goals were set in Q1 2025.');
    expect(emptyPlan('alignment', 'Q1 2025', 'past').title).toBe('Nothing was aligned in Q1 2025.');
    expect(emptyPlan('drafts', 'Q1 2025', 'past').title).toBe('No drafts in Q1 2025.');
    expect(emptyPlan('drafts', 'Q4 2026', 'current').title).toBe('No drafts.');
    expect(GOALS.empty.approvals('current', 'Q4 2026')).toBe('Nothing is waiting for your approval.');
    expect(GOALS.empty.approvals('past', 'Q1 2025')).toBe('Nothing in Q1 2025 is waiting for your approval.');
  });

  it('offers no button: the header\'s "New goal" is the one way to add a goal (ui-standards 4, Empty card)', () => {
    for (const view of VIEWS) expect(Object.keys(emptyPlan(view, 'Q4 2026', 'current')), view).toEqual(['title']);
  });

  it('keeps the one button of a status filter that hides every goal', () => {
    expect(GOALS.empty.status.action).toBe('Show all statuses');
  });
});

describe('the weekly chart with nothing to draw', () => {
  it('says what shows there and when, in the product voice, not a log line', () => {
    expect(GOALS.chart.empty('current', 'Q4 2026')).toBe('Weekly progress shows up after the first goal update.');
    expect(GOALS.chart.empty('current', 'Q4 2026')).not.toMatch(/No weekly history/);
    expect(GOALS.chart.empty('past', 'Q1 2025')).toBe('No goal progress was recorded in Q1 2025.');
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

describe('the weight line under My goals', () => {
  it('is left out for someone whose own goals are all above individual level, and kept for anyone with weight to speak of', () => {
    const company = listOf([goal(1, { level: 'company', weight: 0 })], { summary: { ...listOf([]).summary, weightTotal: 0 } });
    expect(weightShown('mine', company)).toBeNull();
    const own = listOf([goal(2, { weight: 0 })], { summary: { ...listOf([]).summary, weightTotal: 0 } });
    expect(weightShown('mine', own)).toBe(0); // their own goals have none assigned yet: the line says so
    const drafted = listOf([], { summary: { ...listOf([]).summary, weightTotal: 60 } });
    expect(weightShown('mine', drafted)).toBe(60);
    expect(weightShown('team', own)).toBeNull();
  });
});
