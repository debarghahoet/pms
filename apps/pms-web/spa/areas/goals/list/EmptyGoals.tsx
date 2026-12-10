// The card of goals with none in it: the kit's EmptyCard (the card's own header and height, one muted line) with the one line the tab
// says. The only button is "Show all statuses", when a status filter hides every goal: the page header offers "New goal", so the
// card never repeats it (ui-standards 4, Empty card).
import { EmptyCard } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { GOALS, type GoalsView } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import { emptyPlan } from './emptyState.ts';

export interface EmptyGoalsProps {
  view: GoalsView;
  /** The quarter the list shows, as a key. */
  period: string;
  search: GoalsSearch;
  /** The quarter has goals, and the status filter hides them all. */
  filteredOut: boolean;
  /** The card's title, as the card of goals has it. */
  heading: string;
}

export function EmptyGoals({ view, period, search, filteredOut, heading }: EmptyGoalsProps): ReactNode {
  const navigate = useNavigate();
  if (filteredOut) {
    return <EmptyCard icon="goal" heading={heading} message={GOALS.empty.status.title} action={{ label: GOALS.empty.status.action, onPress: () => void navigate({ href: goalsHref(search, { status: undefined }) }) }} />;
  }
  return <EmptyCard icon="goal" heading={heading} message={emptyPlan(view, GOALS.period(period)).title} />;
}
