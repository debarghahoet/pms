// The tasks area's chunk: SCR-02 My tasks, the home for every role (09 §3.3, W-01, W-02), for the proof of concept's
// two task kinds (API-007). Built on proposal: AG-00 lifted the AG-01 gate (14 §5) for this slice.
// TODO(AG-09 CMP-47, CMP-35, CMP-34): TaskList, DueBadge and StatusChip replace TaskRow and its parts; their entries'
// anatomy and tokens are followed here. Not built: the director's grouped card and "Start next" (CMP-48), the role's
// summary panel (§3.3), the first-run panel, "Waiting for your decision", and "Submit and start next" (WI-UX-06).
import type { Task } from '@pms/contracts/api';
import { Icon, InlineMessage, Link, PageHeader, cx } from '@pms/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useId, useState, useSyncExternalStore } from 'react';
import { istToday } from '../../format.ts';
import { TryAgain } from '../../routing/outcomes.tsx';
import { TASKS } from './copy.ts';
import { dueBadge, groupTasks, taskContext, taskHref, taskKey, taskTitle } from './model.ts';
import styles from './tasks.module.css';

const tasksApi = getRouteApi('/signed-in/tasks');

const SEPARATOR = ' · ';

/**
 * The list comes with the route (its loader), so the page renders once, with it (LS-1). A list that couldn't be read
 * leaves the last one this visit read, marked as possibly out of date; with none, the region says so. Either way, the
 * region's button runs the load again, since the notice bar's "Try again" asks only whether the PMS answers.
 */
export function TasksPage(): ReactNode {
  const { tasks, outOfDate } = tasksApi.useLoaderData();
  const { system } = tasksApi.useRouteContext();
  const router = useRouter();
  const readOnly = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice) === 'read-only';
  const [today] = useState(istToday);
  const tryAgain = <TryAgain run={() => router.invalidate()} label={TASKS.reload} pendingLabel={TASKS.reloading} />;

  return (
    <div className={styles.page}>
      <PageHeader title={TASKS.title} />
      <div className={styles.list}>
        {tasks === null ? (
          <InlineMessage variant="error" actions={tryAgain}>
            {TASKS.failed}
          </InlineMessage>
        ) : (
          <>
            {outOfDate ? (
              <InlineMessage variant="warning" actions={tryAgain}>
                {TASKS.outOfDate}
              </InlineMessage>
            ) : null}
            {tasks.length === 0 ? <p className={styles.empty}>{TASKS.empty}</p> : null}
            {groupTasks(tasks, today).map((group) => (
              <div key={group.key} className={styles.group}>
                <h2 className={styles.groupTitle}>{TASKS.groups[group.key]}</h2>
                <ul className={styles.items}>
                  {group.tasks.map((task) => (
                    <TaskRow key={taskKey(task)} task={task} today={today} readOnly={readOnly} />
                  ))}
                </ul>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * One task (12 CMP-47): its verb and object as the row's one link, then a line with its status, programme, month,
 * "for [manager]" and due badge, which is the link's description, so the badge is heard with it.
 */
function TaskRow({ task, today, readOnly }: { task: Task; today: string; readOnly: boolean }): ReactNode {
  const metaId = useId();
  const title = taskTitle(task, today);
  const due = dueBadge(task, today);
  // read-only mode refuses API-012, so a check-in not started can't be opened; the notice bar says why (SCR-02)
  const opens = !(readOnly && task.kind === 'hold_checkin' && task.recordId === null);
  return (
    <li className={styles.task}>
      <div className={styles.title}>
        {opens ? (
          <Link variant="standalone" href={taskHref(task)} aria-describedby={metaId}>
            {title}
          </Link>
        ) : (
          <span>{title}</span>
        )}
      </div>
      <p id={metaId} className={styles.meta}>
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
    </li>
  );
}
