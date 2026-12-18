// Self feedback while it loads: the route's `pendingComponent` (11 §11.4 rule 4). The page's header over the table card's box, so the
// page lands where it stood.
import { Card, DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { Page, SkeletonAction } from '../../shared/layout.tsx';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { MINE_COLUMNS } from './columns.ts';
import { SELF_FEEDBACK as COPY } from './copy.ts';

export function SelfFeedbackPending(): ReactNode {
  return (
    <Page title={COPY.title} purpose={COPY.purpose} busy actions={<SkeletonAction>{COPY.actions.give}</SkeletonAction>}>
      <Dash>
        <DashRow height="chart" columns="1">
          <Card as="section" fixed padding="sm" icon="message" heading={COPY.list.heading}>
            <DataTable flush truncate loading caption={COPY.list.caption} columns={MINE_COLUMNS} rows={[]} rowKey={() => ''} density="regular" />
          </Card>
        </DashRow>
      </Dash>
    </Page>
  );
}
