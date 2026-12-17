// My tasks while its list loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms
// (11 §11.4 rule 4). It is imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for
// (rule 6). The header is the page's own; the filter, the card and the figures after it have the page's boxes, and the card's rows
// are bars (11 §11.6 rules 1 to 4). The router has already waited the 300 ms, so the bars show at once.
import type { ReactNode } from 'react';
import { Page } from '../../shared/layout.tsx';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { Filter } from './components/Filter.tsx';
import { TasksCard } from './components/TasksCard.tsx';
import { Tiles } from './components/Tiles.tsx';
import { TASKS } from './copy.ts';

export function TasksPending(): ReactNode {
  return (
    <Page title={TASKS.title} purpose={TASKS.purpose} busy>
      <Dash>
        <Filter due={undefined} />
        <DashRow height="chart" columns="1">
          <TasksCard rows={null} shared="" canStart={false} />
        </DashRow>
        <Tiles groups={null} />
      </Dash>
    </Page>
  );
}
