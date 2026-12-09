// The tasks area's chunk: SCR-02 My tasks, the home for every role (09 §3.3, W-01, W-02), for the proof of concept's
// two task kinds (API-007). Built on proposal: AG-00 lifted the AG-01 gate (14 §5) for this slice.
// TODO(AG-09 CMP-47, CMP-35, CMP-34): TaskList, DueBadge and StatusChip replace TaskRow and its parts; their entries'
// anatomy and tokens are followed here. Not built: the director's grouped card and "Start next" (CMP-48), the role's
// summary panel (§3.3), the first-run panel, "Waiting for your decision", and "Submit and start next" (WI-UX-06).
import type { Task } from '@pms/contracts/api';
import { Card, Icon, InlineMessage, Link, cx } from '@pms/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useId, useState, useSyncExternalStore } from 'react';
import { istToday } from '../../format.ts';
import { TryAgain } from '../../routing/outcomes.tsx';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { TASKS } from './copy.ts';
import { dueBadge, groupTasks, taskContext, taskHref, taskKey, tasksHref, taskTitle } from './model.ts';
import { Tiles } from './parts.tsx';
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
  const { due } = tasksApi.useSearch();
  const readOnly = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice) === 'read-only';
  const [today] = useState(istToday);
  const tryAgain = <TryAgain run={() => router.invalidate()} label={TASKS.reload} pendingLabel={TASKS.reloading} />;

  const all = tasks === null ? [] : groupTasks(tasks, today);
  // a figure above opens its group alone, with the way back to all of them
  const groups = due === undefined ? all : all.filter((group) => group.key === due);
  return (
    <Page title={TASKS.title}>
      {tasks === null ? null : <Tiles tasks={tasks} today={today} />}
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
            {tasks.length === 0 ? <PageEmpty title={TASKS.empty} level={3}>{TASKS.emptyBody}</PageEmpty> : null}
            {due !== undefined && tasks.length > 0 ? (
              <Link variant="standalone" href={tasksHref()}>
                {TASKS.tiles.showAll}
              </Link>
            ) : null}
            {due !== undefined && tasks.length > 0 && groups.length === 0 ? <PageEmpty title={TASKS.tiles.nothingHere} level={3} /> : null}
            {groups.map((group) => (
              <div key={group.key} className={styles.group}>
                <h2 className={styles.groupTitle}>{TASKS.groups[group.key]}</h2>
                <Card padding="sm" className="motion-rise">
                  <ul className={styles.items}>
                    {group.tasks.map((task) => (
                      <TaskRow key={taskKey(task)} task={task} today={today} readOnly={readOnly} />
                    ))}
                  </ul>
                </Card>
              </div>
            ))}
          </>
        )}
      </div>
    </Page>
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
