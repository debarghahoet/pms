// A tab with no goals: what there is none of, and the one action. Two cases: the quarter has goals but none with the chosen
// status (the action clears the filter), or the tab is empty (the action starts a goal, unless the person may not).
import type { WsOkrContext, WsOkrLevel } from '@pms/contracts/api';
import { Button } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PageEmpty } from '../../../shared/layout.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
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
}

export function EmptyGoals({ view, period, search, context, filteredOut, onCreate }: EmptyGoalsProps): ReactNode {
  const viewOnly = useViewOnly();
  const navigate = useNavigate();
  if (filteredOut) {
    return (
      <PageEmpty title={GOALS.empty.status.title} reserveRows={6} action={<Button onPress={() => void navigate({ href: goalsHref(search, { status: undefined }) })}>{GOALS.empty.status.action}</Button>}>
        {GOALS.empty.status.body}
      </PageEmpty>
    );
  }
  const plan = emptyPlan(view, GOALS.period(period), context);
  const action = plan.action;
  return (
    <PageEmpty
      title={plan.title}
      reserveRows={plan.rows}
      action={
        action === null ? null : (
          <Button onPress={() => onCreate(action.level)} {...viewOnlyProps(viewOnly)}>
            {action.label}
          </Button>
        )
      }
    >
      {plan.body}
    </PageEmpty>
  );
}
