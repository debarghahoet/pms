// Small shared pieces of the drawer: an empty state for a panel inside it, which the kit's EmptyState gives without
// the page's own frame.
import { EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';

/** The empty state of a panel in the drawer: a title, a sentence and, when the person can, the one action. */
export function PageEmptyInline({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }): ReactNode {
  return (
    <EmptyState title={title} headingLevel={4} bordered {...(action === undefined || action === null ? {} : { action })}>
      {children}
    </EmptyState>
  );
}
