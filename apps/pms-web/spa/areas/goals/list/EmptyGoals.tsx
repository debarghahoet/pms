// A tab with no goals, as the kit's empty card (the same header and height as the card of goals): one line on what there is none of,
// and the one quiet action. Two cases: the quarter has goals but none with the chosen
// status (the action clears the filter), or the tab is empty (the action starts a goal, unless the person may not).
import type { WsOkrContext, WsOkrLevel } from '@pms/contracts/api';
import { EmptyCard } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { GOALS, type GoalsView } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import { emptyPlan } from './emptyState.ts';

export interface EmptyGoalsProps {
  view: GoalsView;
  /** The quarter the list shows, as a key. */
  period: string;
  search: GoalsSearch;
  context: WsOkrContext | null;
  /** The quarter has goals, and the status filter hides them all. */
  filteredOut: boolean;
  onCreate: (level: WsOkrLevel) => void;
  /** The card's title, as the card of goals has it. */
  heading: string;
}

export function EmptyGoals({ view, period, search, context, filteredOut, onCreate, heading }: EmptyGoalsProps): ReactNode {
  const viewOnly = useViewOnly();
  const navigate = useNavigate();
  if (filteredOut) {
    return <EmptyCard icon="goal" heading={heading} message={GOALS.empty.status.title} action={{ label: GOALS.empty.status.action, onPress: () => void navigate({ href: goalsHref(search, { status: undefined }) }) }} />;
  }
  const plan = emptyPlan(view, GOALS.period(period), context);
  const action = plan.action;
  // while viewing as someone nothing can be created, so no button
  return <EmptyCard icon="goal" heading={heading} message={plan.title} {...(action === null || viewOnly ? {} : { action: { label: action.label, onPress: () => onCreate(action.level) } })} />;
}
