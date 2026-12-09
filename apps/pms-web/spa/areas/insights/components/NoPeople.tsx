// The two empty states a page of people can show, for both tabs, each with one clear action. Only the page's own
// navigation is passed in, so these draw and do not decide.
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { PageEmpty } from '../../../shared/layout.tsx';
import { INSIGHTS } from '../copy.ts';

/** A department with nobody in it (a stale link, or one outside a manager's reach): the way out is every department. */
export function NoneInDepartment({ onShowAll }: { onShowAll: () => void }): ReactNode {
  return (
    <PageEmpty title={INSIGHTS.people.none.title} reserveRows={6} action={<Button onPress={onShowAll}>{INSIGHTS.people.none.action}</Button>}>
      {INSIGHTS.people.none.body}
    </PageEmpty>
  );
}

/** Nobody yet: an admin may add the first people; while viewing as someone nothing can be added, so no action is offered. */
export function NoPeopleYet({ onAdd }: { onAdd: (() => void) | undefined }): ReactNode {
  return (
    <PageEmpty title={INSIGHTS.people.none.addTitle} reserveRows={6} {...(onAdd === undefined ? {} : { action: <Button onPress={onAdd}>{INSIGHTS.people.none.add}</Button> })}>
      {INSIGHTS.people.none.addBody}
    </PageEmpty>
  );
}
