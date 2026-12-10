// @vitest-environment node
import type { WsOkrContext } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { GOALS, type GoalsView } from '../copy.ts';
import { emptyPlan } from './emptyState.ts';

const context = (can: Partial<WsOkrContext['can']>): WsOkrContext => ({
  today: '2026-12-09',
  currentPeriodKey: '2026-Q4',
  periods: [{ key: '2026-Q4', from: '2026-10-01', to: '2026-12-31' }],
  departments: [],
  me: { departmentId: null, managerIds: [] },
  can: { company: false, department: false, assign: false, ...can },
});

describe('the empty state of a tab', () => {
  it('has a title, a sentence and a height for every tab', () => {
    for (const view of ['mine', 'drafts', 'team', 'department', 'company', 'alignment'] satisfies GoalsView[]) {
      const plan = emptyPlan(view, 'Q4 2026', context({}));
      expect(plan.title, view).not.toBe('');
      expect(plan.body, view).not.toBe('');
      expect(plan.rows, view).toBeGreaterThan(0);
    }
  });

  it('offers a department goal only to someone who may set one, and says who sets them otherwise', () => {
    const cannot = emptyPlan('department', 'Q4 2026', context({}));
    const can = emptyPlan('department', 'Q4 2026', context({ department: true }));
    expect(cannot.action).toBeNull();
    expect(cannot.body).toBe(GOALS.empty.department.body);
    expect(can.action).toEqual({ label: GOALS.empty.department.action, level: 'department' });
    expect(can.body).toBe(GOALS.empty.department.bodyCan);
  });

  it('offers a company goal only to someone who may set one', () => {
    expect(emptyPlan('company', 'Q4 2026', null).action).toBeNull();
    expect(emptyPlan('company', 'Q4 2026', context({ company: true })).action).toEqual({ label: GOALS.empty.company.action, level: 'company' });
  });

  it('starts an individual goal from the tabs everyone can fill, and the alignment tab starts at the top for someone who may', () => {
    expect(emptyPlan('mine', 'Q4 2026', null).action).toEqual({ label: GOALS.newGoal, level: 'individual' });
    expect(emptyPlan('drafts', 'Q4 2026', null).action?.level).toBe('individual');
    expect(emptyPlan('alignment', 'Q4 2026', null).action?.level).toBe('individual');
    expect(emptyPlan('alignment', 'Q4 2026', context({ company: true })).action?.level).toBe('company');
  });
});

describe('the weekly chart with nothing to draw', () => {
  it('says what shows there and when, in the product voice, not a log line', () => {
    expect(GOALS.chart.empty).toBe('Weekly progress shows here once goals have updates.');
    expect(GOALS.chart.empty).not.toMatch(/No weekly history/);
  });
});
