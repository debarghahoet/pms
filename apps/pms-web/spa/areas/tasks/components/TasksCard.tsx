// The open tasks in one card of the chart row's height: a compact row for each, most urgent first, scrolling inside the card, or a
// short centred message in the same height when there is nothing to show or the list could not be read. What every row shares (the
// programme, the month) is said once, in the card's foot.
import { Card, EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';
import { TASKS } from '../copy.ts';
import styles from '../tasks.module.css';
import { TaskRow, TaskRowSkeleton, type TaskRowProps } from './TaskRow.tsx';
import type { TaskRowData } from '../model.ts';

export interface TasksCardProps extends Pick<TaskRowProps, 'canStart' | 'heldReasonId'> {
  /** The rows, or null while they load. */
  rows: readonly TaskRowData[] | null;
  /** What every row shares, said once. */
  shared: string;
  /** Shown instead of the rows when there are none, or when the list could not be read: a title, a line and the one thing to do. */
  message?: { title: string; body?: string; action?: ReactNode } | undefined;
}

export function TasksCard({ rows, shared, message, canStart, heldReasonId }: TasksCardProps): ReactNode {
  // ADOPT: Card info tooltip for the heading's definition
  return (
    <Card as="section" fixed className="motion-rise" padding="sm" icon="tasks" heading={TASKS.card.heading} {...(shared === '' || message !== undefined ? {} : { footer: <span className={styles.shared}>{TASKS.card.sharedFoot(shared)}</span> })}>
      {rows === null ? (
        <ul className={styles.rows} role="list" aria-hidden="true">
          {Array.from({ length: 5 }, (_, index) => (
            <TaskRowSkeleton key={index} />
          ))}
        </ul>
      ) : message !== undefined ? (
        <EmptyState size="compact" headingLevel={3} title={message.title} {...(message.action === undefined ? {} : { action: message.action })}>
          {message.body}
        </EmptyState>
      ) : (
        <ul className={styles.rows} role="list">
          {rows.map((row) => (
            <TaskRow key={row.key} row={row} canStart={canStart} heldReasonId={heldReasonId} />
          ))}
        </ul>
      )}
    </Card>
  );
}
