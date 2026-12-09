// What each tab says when it has no goals, and the one action that fills it: a table of the cases, so the screen draws
// them all the same way. Pure, so it is checked without a screen.
import type { WsOkrContext, WsOkrLevel } from '@pms/contracts/api';
import { GOALS, type GoalsView } from '../copy.ts';

export interface EmptyPlan {
  title: string;
  body: string;
  /** The list's skeleton rows the panel is as tall as, so the page does not move when the data arrives. */
  rows: number;
  /** The one action, or null when the person can do nothing about it. `level` is what the new-goal drawer opens at. */
  action: { label: string; level: WsOkrLevel } | null;
}

/** The empty state of a tab in a quarter (`period`, as "Q4 2026"), for someone with these permissions. */
export function emptyPlan(view: GoalsView, period: string, context: WsOkrContext | null): EmptyPlan {
  switch (view) {
    case 'department': {
      const can = context?.can.department === true;
      return { title: GOALS.empty.department.title(period), body: can ? GOALS.empty.department.bodyCan : GOALS.empty.department.body, rows: 6, action: can ? { label: GOALS.empty.department.action, level: 'department' } : null };
    }
    case 'company': {
      const can = context?.can.company === true;
      return { title: GOALS.empty.company.title(period), body: can ? GOALS.empty.company.bodyCan : GOALS.empty.company.body, rows: 6, action: can ? { label: GOALS.empty.company.action, level: 'company' } : null };
    }
    case 'team':
      return { title: GOALS.empty.team.title(period), body: GOALS.empty.team.body, rows: 6, action: { label: GOALS.empty.team.action, level: 'individual' } };
    case 'drafts':
      return { title: GOALS.empty.drafts.title, body: GOALS.empty.drafts.body, rows: 6, action: { label: GOALS.newGoal, level: 'individual' } };
    case 'alignment':
      return { title: GOALS.empty.alignment.title(period), body: GOALS.empty.alignment.body, rows: 5, action: { label: GOALS.newGoal, level: context?.can.company === true ? 'company' : 'individual' } };
    case 'mine':
      return { title: GOALS.empty.mine.title(period), body: GOALS.empty.mine.body, rows: 6, action: { label: GOALS.newGoal, level: 'individual' } };
  }
}
