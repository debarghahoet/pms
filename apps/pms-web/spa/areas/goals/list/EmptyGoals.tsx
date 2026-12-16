// The card of goals with none in it: the kit's EmptyCard (the card's own header and height, one muted line) with the one line the tab
// says. The only button is "Show all statuses", when a status filter hides every goal: the page header offers "New goal", so the
// card never repeats it (ui-standards 4, Empty card).
import { EmptyCard } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import type { PeriodState } from '../../../shared/period.ts';
import { GOALS, type GoalsView } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import { columnsFor } from './columns.ts';
import { emptyPlan } from './emptyState.ts';

export interface EmptyGoalsProps {
  view: GoalsView;
  /** The quarter the list shows, as a key. */
  period: string;
  /** Where that quarter stands against today: a closed one says what was, not what is yet to come. */
  state: PeriodState;
  search: GoalsSearch;
  /** The quarter has goals, and the status filter hides them all. */
  filteredOut: boolean;
  /** The card's title, as the card of goals has it. */
  heading: string;
}

export function EmptyGoals({ view, period, state, search, filteredOut, heading }: EmptyGoalsProps): ReactNode {
  const navigate = useNavigate();
  // the tabs of goals are one table, so their empty card draws that table's ghost in its own columns; the alignment tree is a hierarchy, a list's ghost
  const ghost = view === 'alignment' ? ({ kind: 'rows' } as const) : ({ kind: 'table', columns: columnsFor(view) } as const);
  if (filteredOut) {
    return <EmptyCard {...ghost} icon="goal" heading={heading} message={GOALS.empty.status.title} action={{ label: GOALS.empty.status.action, onPress: () => void navigate({ href: goalsHref(search, { status: undefined }) }) }} />;
  }
  return <EmptyCard {...ghost} icon="goal" heading={heading} message={emptyPlan(view, GOALS.period(period), state).title} />;
}
