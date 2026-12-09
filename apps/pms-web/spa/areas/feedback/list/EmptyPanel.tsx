// A tab with nothing in it: what belongs there and the one action that fills it. A write, so disabled (with the reason)
// while an admin views as someone.
import { Button, EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';

/** The empty panel is as tall as the skeleton's table: its header and five rows of 48, in the kit's 40 px rows. */
const EMPTY_ROWS = 7;

export interface EmptyPanelProps {
  title: string;
  body: string;
  action: string;
  onAction: () => void;
  /** View-only: the action is a write. Leave out for one that is not (showing all requests again). */
  viewOnly?: boolean;
}

/** The tab panel's empty state: the page's h1 is followed by this h2, so the outline never skips a level. */
export function EmptyPanel({ title, body, action, onAction, viewOnly = false }: EmptyPanelProps): ReactNode {
  return (
    <EmptyState
      title={title}
      headingLevel={2}
      reserveRows={EMPTY_ROWS}
      action={
        <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={onAction}>
          {action}
        </Button>
      }
    >
      {body}
    </EmptyState>
  );
}
