// Given: the feedback the person gave without being asked, and whether their manager can read it.
import type { WsFeedbackGivenEntry } from '@pms/contracts/api';
import { DataTable, type DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { PersonCell } from '../common/PersonCell.tsx';
import { SharingChip } from '../common/StateChips.tsx';
import { FEEDBACK } from '../copy.ts';
import { EmptyPanel } from './EmptyPanel.tsx';
import { requestHref } from './requestHref.ts';

export function GivenList({ rows }: { rows: readonly WsFeedbackGivenEntry[] }): ReactNode {
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const columns: DataTableColumn<WsFeedbackGivenEntry>[] = [
    { id: 'to', header: FEEDBACK.table.person, cell: (row) => <PersonCell person={row.subject} /> },
    { id: 'sharing', header: FEEDBACK.table.sharing, cell: (row) => <SharingChip shared={row.sharedWithManager} /> },
    { id: 'when', header: FEEDBACK.table.when, cell: (row) => formatDateTime(row.givenAt) },
  ];
  return (
    <DataTable
      caption={FEEDBACK.table.given}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowHref={(row) => requestHref('given', row.id)}
      density="control"
      empty={<EmptyPanel {...FEEDBACK.empty.given} onAction={() => compose.open('feedback')} viewOnly={viewOnly} />}
    />
  );
}
