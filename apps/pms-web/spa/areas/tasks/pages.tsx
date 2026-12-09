// The tasks area's chunk: SCR-02 My tasks, the home for every role (09 §3.3, W-01, W-02), for the proof of concept's
// two task kinds (API-007). The page composes its parts from ./components.
import { InlineMessage, Link } from '@pms/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useState, useSyncExternalStore } from 'react';
import { istToday } from '../../format.ts';
import { TryAgain } from '../../routing/outcomes.tsx';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { VIEW_ONLY_REASON_ID, useViewOnly } from '../../shared/viewAs/index.ts';
import { TaskGroup } from './components/TaskGroup.tsx';
import { Tiles } from './components/Tiles.tsx';
import { TASKS } from './copy.ts';
import { groupTasks } from './model.ts';
import { tasksHref } from './route.ts';
import styles from './tasks.module.css';

const tasksApi = getRouteApi('/signed-in/tasks');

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
  const viewOnly = useViewOnly();
  const readOnly = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice) === 'read-only';
  const [today] = useState(istToday);
  const tryAgain = <TryAgain run={() => router.invalidate()} label={TASKS.reload} pendingLabel={TASKS.reloading} />;

  // a figure above opens its group alone, with the way back to all of them
  const all = tasks === null ? [] : groupTasks(tasks, today);
  const groups = due === undefined ? all : all.filter((group) => group.key === due);
  const hasTasks = tasks !== null && tasks.length > 0;
  const row = { today, canStart: !(readOnly || viewOnly), heldReasonId: viewOnly ? VIEW_ONLY_REASON_ID : undefined };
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
            {hasTasks ? null : <PageEmpty title={TASKS.empty}>{TASKS.emptyBody}</PageEmpty>}
            {due !== undefined && hasTasks ? (
              <Link variant="standalone" href={tasksHref()}>
                {TASKS.tiles.showAll}
              </Link>
            ) : null}
            {due !== undefined && hasTasks && groups.length === 0 ? <PageEmpty title={TASKS.tiles.nothingHere} /> : null}
            {groups.map((group) => (
              <TaskGroup key={group.key} group={group} {...row} />
            ))}
          </>
        )}
      </div>
    </Page>
  );
}
