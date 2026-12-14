// The empty state of a panel inside the drawer: the kit's EmptyState without the page's own frame, one level under the
// drawer's title. One plain sentence and, when the person can fix it, one quiet action under it.
import { EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';

export function PanelEmpty({ title, action }: { title: string; action?: ReactNode }): ReactNode {
  return <EmptyState title={title} headingLevel={3} bordered placeholder={{ kind: 'rows' }} {...(action === undefined || action === null ? {} : { action })} />;
}
