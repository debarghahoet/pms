// Mine: the request that is open for me (the page's main job), then what I have given, newest first. A row opens its drawer.
import type { PilotSelfFeedback } from '@pms/contracts/api';
import { Card, DataTable, EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { MINE_COLUMNS } from '../columns.ts';
import { OpenRequestCard } from './OpenRequestCard.tsx';

export interface MineTabProps {
  open: PilotSelfFeedback | null;
  items: readonly PilotSelfFeedback[];
}

export function MineTab({ open, items }: MineTabProps): ReactNode {
  return (
    <Dash>
      {open === null ? null : <OpenRequestCard request={open} />}
      <DashRow height="chart" columns="1" tour="self-feedback.list">
        {items.length === 0 ? (
          <EmptyCard kind="table" columns={MINE_COLUMNS} heading={COPY.list.heading} icon="message" message={COPY.list.empty} />
        ) : (
          <Card as="section" fixed padding="sm" icon="message" heading={COPY.list.heading}>
            <DataTable flush truncate caption={COPY.list.caption} columns={MINE_COLUMNS} rows={items} rowKey={(row) => row.id} density="regular" rowHref={(row) => `/self-feedback?feedback=${row.id}`} />
          </Card>
        )}
      </DashRow>
    </Dash>
  );
}
