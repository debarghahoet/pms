// Requested: the requests about the people the person manages, with the status filter in the address.
import type { WsFeedbackRequested } from '@pms/contracts/api';
import { type DataTableColumn, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { dueText } from '../common/dates.ts';
import { PersonCell } from '../common/PersonCell.tsx';
import { RequestStateChip } from '../common/StateChips.tsx';
import { FEEDBACK } from '../copy.ts';
import { requestHref } from './requestHref.ts';
import { TableCard } from './TableCard.tsx';
import { useStatusFilter } from './useStatusFilter.ts';

export function RequestedList({ rows }: { rows: readonly WsFeedbackRequested[] }): ReactNode {
  const { status, setStatus } = useStatusFilter();
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const shown = status === undefined ? rows : rows.filter((row) => row.state === status);
  const columns: DataTableColumn<WsFeedbackRequested>[] = [
    { id: 'about', header: FEEDBACK.table.person, cell: (row) => <PersonCell person={row.subject} /> },
    { id: 'by', header: FEEDBACK.table.from, cell: (row) => (row.kind === 'given' ? FEEDBACK.table.givenBy(row.requestedBy.displayName) : row.requestedBy.displayName) },
    { id: 'due', header: FEEDBACK.table.due, cell: (row) => dueText(row.dueOn) },
    { id: 'status', header: FEEDBACK.table.status, cell: (row) => <RequestStateChip state={row.state} /> },
    {
      id: 'responses',
      header: FEEDBACK.table.responses,
      align: 'end',
      cell: (row) =>
        row.kind === 'given' ? null : (
          <ProgressBar
            label={FEEDBACK.table.responses}
            hideLabel
            size="sm"
            value={row.invited === 0 ? 0 : (row.submitted / row.invited) * 100}
            valueText={FEEDBACK.table.responsesText(row.submitted, row.invited)}
          />
        ),
    },
  ];
  const filtered = status !== undefined && rows.length > 0;
  return (
    <TableCard
      heading={FEEDBACK.card.requested}
      info={FEEDBACK.card.info.requested}
      caption={FEEDBACK.table.requested}
      columns={columns}
      rows={shown}
      rowKey={(row) => row.id}
      rowHref={(row) => requestHref('requested', row.id, status)}
      empty={
        filtered
          ? { message: FEEDBACK.empty.filtered.message, action: { label: FEEDBACK.empty.filtered.action, onPress: () => setStatus('all') } }
          : { message: FEEDBACK.empty.requested.message, ...(viewOnly ? {} : { action: { label: FEEDBACK.empty.requested.action, onPress: () => compose.open('request') } }) }
      }
    />
  );
}
