// Requested: the requests about the people the person manages, with the status filter in the address.
import type { WsFeedbackRequested } from '@pms/contracts/api';
import { DataTable, type DataTableColumn, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { dueText } from '../common/dates.ts';
import { PersonCell } from '../common/PersonCell.tsx';
import { RequestStateChip } from '../common/StateChips.tsx';
import { FEEDBACK } from '../copy.ts';
import { EmptyPanel } from './EmptyPanel.tsx';
import styles from './list.module.css';
import { requestHref } from './requestHref.ts';
import { StatusFilter } from './StatusFilter.tsx';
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
    {
      id: 'responses',
      header: FEEDBACK.table.responses,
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
    { id: 'status', header: FEEDBACK.table.status, cell: (row) => <RequestStateChip state={row.state} /> },
  ];
  return (
    <div className={styles.listStack}>
      <StatusFilter status={status} count={shown.length} onChange={setStatus} />
      <DataTable
        caption={FEEDBACK.table.requested}
        columns={columns}
        rows={shown}
        rowKey={(row) => row.id}
        rowHref={(row) => requestHref('requested', row.id, status)}
        density="control"
        empty={
          status !== undefined && rows.length > 0 ? (
            <EmptyPanel {...FEEDBACK.empty.filtered} onAction={() => setStatus('all')} />
          ) : (
            <EmptyPanel {...FEEDBACK.empty.requested} onAction={() => compose.open('request')} viewOnly={viewOnly} />
          )
        }
      />
    </div>
  );
}
