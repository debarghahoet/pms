// The empty state of a panel inside the drawer: the kit's EmptyState without the page's own frame, one level under the
// drawer's section headings.
import { EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';

/** A title, a sentence and, when the person can, the one action. */
export function PanelEmpty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }): ReactNode {
  return (
    <EmptyState title={title} headingLevel={3} bordered {...(action === undefined || action === null ? {} : { action })}>
      {children}
    </EmptyState>
  );
}
