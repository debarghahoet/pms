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
import { listOf } from './model.ts';

const tasksApi = getRouteApi('/signed-in/tasks');

/**
 * The list comes with the route (its loader), so the page renders once, with it (LS-1). A list that couldn't be read
 * leaves the last one this visit read, marked as possibly out of date; with none, the card says so. Either way, the
 * button runs the load again, since the notice bar's "Try again" asks only whether the PMS answers.
 */
export function TasksPage(): ReactNode {
  const { tasks, attention, outOfDate } = tasksApi.useLoaderData();
  const { system } = tasksApi.useRouteContext();
  const router = useRouter();
  const { due } = tasksApi.useSearch();
  const viewOnly = useViewOnly();
  const readOnly = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice) === 'read-only';
  const [today] = useState(istToday);
  const tryAgain = <TryAgain run={() => router.invalidate()} label={TASKS.reload} pendingLabel={TASKS.reloading} />;
  const reload = { label: TASKS.reload, onPress: () => void router.invalidate() };

  const list = listOf(tasks ?? [], attention, today, due, due === undefined ? '' : `due=${due}`);
  const rows = list.entries.map((entry) => entry.row);
  const shared = list.shared;
  const message =
    tasks === null
      ? { text: TASKS.failed, action: reload }
      : list.groups.length === 0
        ? { text: TASKS.empty }
        : rows.length === 0
          ? { text: TASKS.tiles.nothingHere }
          : undefined;
  return (
    <Page title={TASKS.title} purpose={TASKS.purpose}>
      <Dash>
        <Filter due={due} />
        {outOfDate ? (
          <InlineMessage variant="warning" actions={tryAgain}>
            {TASKS.outOfDate}
          </InlineMessage>
        ) : null}
        <DashRow height="chart" columns="1">
          <TasksCard rows={rows} shared={shared.join(' · ')} message={message} canStart={!(readOnly || viewOnly)} heldReasonId={viewOnly ? VIEW_ONLY_REASON_ID : undefined} />
        </DashRow>
        <Tiles groups={tasks === null ? null : list.groups} failed={tasks === null} />
      </Dash>
      <CheckinOverlays open="write" preload />
    </Page>
  );
}
