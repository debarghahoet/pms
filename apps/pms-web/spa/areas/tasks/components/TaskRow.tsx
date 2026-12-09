// One task of the list (12 CMP-47): its verb and object as the row's one link, then a line with its status, programme,
// month, "for [manager]" and due badge, which is the link's description, so the badge is heard with it.
import type { Task } from '@pms/contracts/api';
import { Icon, Link, cx } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { TASKS } from '../copy.ts';
import { dueBadge, taskHref, taskTitle } from '../../../shared/tasks.ts';
import { taskContext } from '../model.ts';
import styles from '../tasks.module.css';

const SEPARATOR = ' · ';

export interface TaskRowProps {
  task: Task;
  /** IST's date, from which the due badge is worked out. */
  today: string;
  /** A check-in not started can be opened (API-012 starts it). False in read-only mode and while viewing as someone. */
  canStart: boolean;
  /** The visible words that say why a check-in can't be started now, when the page has them (the view-only bar). */
  heldReasonId?: string | undefined;
}

/** The row's status and due words, the link's description. */
function TaskMeta({ task, today, id }: { task: Task; today: string; id: string }): ReactNode {
  const due = dueBadge(task, today);
  return (
    <p id={id} className={styles.meta}>
      {task.kind === 'hold_checkin' ? (
        <>
          <span className={styles.status}>
            <Icon name={task.state === 'pending' ? 'circle' : 'half-circle'} size="sm" />
            {TASKS.status[task.state]}
          </span>
          {SEPARATOR}
        </>
      ) : null}
      {taskContext(task).join(SEPARATOR)}
      {SEPARATOR}
      <span className={cx(styles.due, due.overdue && styles.overdue)}>
        {due.overdue ? <Icon name="triangle" size="sm" /> : null}
        {due.text}
      </span>
    </p>
  );
}

export function TaskRow({ task, today, canStart, heldReasonId }: TaskRowProps): ReactNode {
  const metaId = useId();
  const title = taskTitle(task, today);
  const opens = canStart || !(task.kind === 'hold_checkin' && task.recordId === null);
  return (
    <li className={styles.task}>
      <div className={styles.title}>
        {opens ? (
          <Link variant="standalone" href={taskHref(task)} aria-describedby={metaId}>
            {title}
          </Link>
        ) : (
          // starting is a write the PMS refuses now: the line is words, and says why where it can
          <span aria-describedby={heldReasonId ? `${metaId} ${heldReasonId}` : metaId}>{title}</span>
        )}
      </div>
      <TaskMeta task={task} today={today} id={metaId} />
    </li>
  );
}
