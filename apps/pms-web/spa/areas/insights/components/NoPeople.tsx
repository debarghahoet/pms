// The empty states of the page, each a card of its row's height with one clear action. Only the page's own navigation is passed in,
// so these draw and do not decide.
import { Button, Card, EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../copy.ts';

/** Nothing to measure yet: the figures stay, and this card says what makes them appear. */
export function EmptyInsights({ action }: { action: ReactNode }): ReactNode {
  return (
    <Card as="section" fixed className="motion-rise" icon="line-chart" heading={INSIGHTS.tabs.overview}>
      <EmptyState size="compact" headingLevel={3} title={INSIGHTS.empty.title} action={action}>
        {INSIGHTS.empty.body}
      </EmptyState>
    </Card>
  );
}

/** A department with nobody in it (a stale link, or one outside a manager's reach): the way out is every department. */
export function NoneInDepartment({ onShowAll }: { onShowAll: () => void }): ReactNode {
  return (
    <Card as="section" fixed className="motion-rise" icon="chart" heading={INSIGHTS.people.cardTitle}>
      <EmptyState size="compact" headingLevel={3} title={INSIGHTS.people.none.title} action={<Button onPress={onShowAll}>{INSIGHTS.people.none.action}</Button>}>
        {INSIGHTS.people.none.body}
      </EmptyState>
    </Card>
  );
}

/** Nobody yet: an admin may add the first people; while viewing as someone nothing can be added, so no action is offered. */
export function NoPeopleYet({ onAdd }: { onAdd: (() => void) | undefined }): ReactNode {
  return (
    <EmptyState size="compact" headingLevel={3} title={INSIGHTS.people.none.addTitle} {...(onAdd === undefined ? {} : { action: <Button onPress={onAdd}>{INSIGHTS.people.none.add}</Button> })}>
      {INSIGHTS.people.none.addBody}
    </EmptyState>
  );
}
