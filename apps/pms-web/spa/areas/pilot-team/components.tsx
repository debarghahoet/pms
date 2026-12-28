// The team table's card, shared by the page and its skeleton (so it is in the eager bundle).
import type { PilotTeamRow } from '@pms/contracts/api';
import { Card, DataTable, type DataTableColumn, EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../_kit/dash.tsx';
import { PILOT_TEAM } from './copy.ts';

export const teamColumns = (): DataTableColumn<PilotTeamRow>[] => {
  const words = PILOT_TEAM.card;
  return [
    { id: 'person', header: words.columns.person, width: '46%', cell: (row) => <span>{row.person.displayName}</span>, title: (row) => row.person.displayName },
    { id: 'checkins', header: words.columns.checkins, align: 'end', cell: (row) => words.of(row.checkinsWritten, row.checkinsDue) },
    { id: 'rated', header: words.columns.rated, align: 'end', cell: (row) => words.of(row.rated, row.rateable) },
    { id: 'toRate', header: words.columns.toRate, align: 'end', cell: (row) => words.toRate(row.toRate) },
  ];
};

export interface TeamCardProps {
  rows: readonly PilotTeamRow[];
  loading?: boolean;
  /** The card's words: My team's by default; a person's page names their own team ("Their team"). */
  words?: { heading: string; info: string; caption: string; empty?: string };
}

export function TeamCard({ rows, loading = false, words: own }: TeamCardProps): ReactNode {
  const words = { ...PILOT_TEAM.card, ...own };
  const columns = teamColumns();
  return (
    <DashRow height="chart" columns="1">
      {rows.length === 0 && !loading ? (
        <EmptyCard kind="table" columns={columns} heading={words.heading} info={words.info} message={words.empty} />
      ) : (
        <Card as="section" fixed padding="sm" heading={words.heading} info={words.info}>
          <DataTable flush truncate caption={words.caption} columns={columns} rows={rows} rowKey={(row) => row.person.id} rowHref={(row) => `/team/${row.person.id}`} loading={loading} />
        </Card>
      )}
    </DashRow>
  );
}
