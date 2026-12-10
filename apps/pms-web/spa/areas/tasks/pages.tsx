// The tasks area's chunk: SCR-02 My tasks, the home for every role (09 §3.3, W-01, W-02), for the proof of concept's
// two task kinds (API-007). The page composes its parts from ./components: the filter, the figures, and the open tasks in one card.
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useState, useSyncExternalStore } from 'react';
import { InlineMessage } from '@pms/ui';
import { istToday } from '../../format.ts';
import { TryAgain } from '../../routing/outcomes.tsx';
import { CheckinOverlays } from '../../shared/CheckinOverlays.tsx';
import { Page } from '../../shared/layout.tsx';
import { VIEW_ONLY_REASON_ID, useViewOnly } from '../../shared/viewAs/index.ts';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { Filter } from './components/Filter.tsx';
import { TasksCard } from './components/TasksCard.tsx';
import { Tiles } from './components/Tiles.tsx';
import { TASKS } from './copy.ts';
import { groupOf, rowOf, sharedContext } from './model.ts';

const tasksApi = getRouteApi('/signed-in/tasks');

/**
 * The list comes with the route (its loader), so the page renders once, with it (LS-1). A list that couldn't be read
 * leaves the last one this visit read, marked as possibly out of date; with none, the card says so. Either way, the
 * button runs the load again, since the notice bar's "Try again" asks only whether the PMS answers.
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
  const reload = { label: TASKS.reload, onPress: () => void router.invalidate() };

  const shown = tasks === null ? [] : due === undefined ? tasks : tasks.filter((task) => groupOf(task, today) === due);
  const shared = sharedContext(shown);
  const rows = shown.map((task) => rowOf(task, today, shared, due === undefined ? '' : `due=${due}`));
  const message =
    tasks === null
      ? { text: TASKS.failed, action: reload }
      : tasks.length === 0
        ? { text: `${TASKS.empty} ${TASKS.emptyBody}` }
        : shown.length === 0
          ? { text: TASKS.tiles.nothingHere }
          : undefined;
  return (
    <Page title={TASKS.title}>
      <Dash>
        <Filter due={due} />
        {outOfDate ? (
          <InlineMessage variant="warning" actions={tryAgain}>
            {TASKS.outOfDate}
          </InlineMessage>
        ) : null}
        <Tiles tasks={tasks} today={today} failed={tasks === null} />
        <DashRow height="chart" columns="1">
          <TasksCard rows={rows} shared={shared.join(' · ')} message={message} canStart={!(readOnly || viewOnly)} heldReasonId={viewOnly ? VIEW_ONLY_REASON_ID : undefined} />
        </DashRow>
      </Dash>
      <CheckinOverlays open="write" preload />
    </Page>
  );
}
