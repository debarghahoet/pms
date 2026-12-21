// The latest updates Keka sent about people, and what happened to each: applied, or kept as it was because someone set it by hand.
import type { PilotKekaEventItem } from '@pms/contracts/api';
import { Card, DataTable, type DataTableColumn, EmptyCard } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { useWorkspace } from '../../../shared/workspace.ts';
import { DashRow } from '../../_kit/dash.tsx';
import { PEOPLE } from '../copy.ts';
import { pilotKekaEventsQuery } from '../queries.ts';
import { kekaWords, visibleEvents } from './kekaWords.ts';

const W = PEOPLE.tree.keka;

const COLUMNS: readonly DataTableColumn<PilotKekaEventItem>[] = [
  { id: 'event', header: W.columns.event, width: '50%', cell: kekaWords },
  { id: 'result', header: W.columns.result, width: '25%', cell: (item) => <StateChip kind="kekaEvent" state={item.status}>{W.statuses[item.status]}</StateChip> },
  { id: 'when', header: W.columns.when, cell: (item) => formatDateTime(item.receivedAt) },
];

export function KekaEventsCard(): ReactNode {
  const { api } = useWorkspace();
  const query = useQuery(pilotKekaEventsQuery(api));
  const items = query.data === undefined ? undefined : visibleEvents(query.data.items);
  const empty = items?.length === 0 ? { message: W.empty } : query.isError && items === undefined ? { message: W.failed, action: { label: PEOPLE.tryAgain, onPress: () => void query.refetch() } } : undefined;
  return (
    <DashRow height="panel" columns="1">
      {empty === undefined ? (
        <Card as="section" fixed padding="sm" icon="cycle" heading={W.heading} info={W.info}>
          <DataTable flush truncate caption={W.caption} columns={COLUMNS} rows={items ?? []} rowKey={(item) => item.id} loading={items === undefined} />
        </Card>
      ) : (
        <EmptyCard kind="table" columns={COLUMNS} heading={W.heading} info={W.info} icon="cycle" {...empty} />
      )}
    </DashRow>
  );
}
