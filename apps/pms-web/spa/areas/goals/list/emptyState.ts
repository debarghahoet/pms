// What each tab says when it has no goals: a table of the cases, so the screen draws them all the same way. Pure, so it is
// checked without a screen. One plain sentence and no button: the page header's "New goal" is the one way to add a goal
// (ui-standards 4, Empty card: a button only where the header does not already offer the action).
import { type PeriodState } from '../../../shared/period.ts';
import { GOALS, type GoalsView } from '../copy.ts';

export interface EmptyPlan {
  /** The one line the card says. */
  title: string;
}

/** The empty state of a tab in a quarter (`period`, as "Q4 2026", and where it stands against today). */
export function emptyPlan(view: GoalsView, period: string, state: PeriodState): EmptyPlan {
  switch (view) {
    case 'drafts':
      return { title: GOALS.empty.drafts(state, period) };
    case 'mine':
    case 'team':
    case 'department':
    case 'company':
    case 'alignment':
      return { title: GOALS.empty[view](state, period) };
  }
}
