// From my team: each direct report's latest self feedback, its date and whether it has been replied to, and any request still open.
// A row opens the report's page, where the replying is. The reads are the reports' own (API-382), one each: a team is a handful.
import { type PilotSelfFeedbackPerson, pilotLevelLabel, type WsPerson } from '@pms/contracts/api';
import { Card, DataTable, type DataTableColumn, EmptyCard, InlineMessage } from '@pms/ui';
import { useQueries, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { formatEventDate } from '../../../format.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { personQuery, reportsQuery } from '../queries.ts';

interface Row {
  person: WsPerson;
  /** Null while their read is in flight. */
  view: PilotSelfFeedbackPerson | null;
}

const latest = (row: Row) => row.view?.items[0] ?? null;

export const TEAM_COLUMNS: DataTableColumn<Row>[] = [
  { id: 'person', header: COPY.team.person, cell: (row) => row.person.displayName },
  { id: 'latest', header: COPY.team.latest, cell: (row) => { const item = latest(row); return item?.submittedAt ? formatEventDate(item.submittedAt) : row.view === null ? '' : COPY.team.none; } },
  { id: 'rating', header: COPY.team.rating, cell: (row) => { const item = latest(row); return item?.level ? pilotLevelLabel(item.level) : ''; } },
  { id: 'reply', header: COPY.team.reply, cell: (row) => { const item = latest(row); return item === null ? '' : item.reply === null ? COPY.team.notReplied : COPY.team.replied; } },
  { id: 'asked', header: COPY.team.asked, cell: (row) => (row.view?.open?.requestedAt ? COPY.team.askedOn(row.view.open.requestedAt) : row.view === null ? '' : COPY.team.dash) },
];

export function TeamTab(): ReactNode {
  const { api } = useWorkspace();
  const reports = useQuery(reportsQuery(api));
  const people = reports.data ?? [];
  const reads = useQueries({ queries: people.map((person) => ({ ...personQuery(api, person.id), retry: false })) });
  const rows: Row[] = people.map((person, index) => ({ person, view: reads[index]?.data ?? null }));
  const failed = reports.isError || reads.some((read) => read.isError);

  if (reports.isSuccess && people.length === 0) {
    return (
      <Dash>
        <DashRow height="chart" columns="1">
          <EmptyCard kind="table" columns={TEAM_COLUMNS} heading={COPY.team.heading} icon="message" message={COPY.team.empty} />
        </DashRow>
      </Dash>
    );
  }
  return (
    <Dash>
      {failed ? <InlineMessage variant="error">{COPY.team.failed}</InlineMessage> : null}
      <DashRow height="chart" columns="1" tour="self-feedback.list">
        <Card as="section" fixed padding="sm" icon="message" heading={COPY.team.heading}>
          <DataTable
            flush
            truncate
            caption={COPY.team.caption}
            columns={TEAM_COLUMNS}
            rows={rows}
            rowKey={(row) => row.person.id}
            density="regular"
            loading={reports.isPending}
            rowHref={(row) => `/team/${row.person.id}`}
          />
        </Card>
      </DashRow>
    </Dash>
  );
}
