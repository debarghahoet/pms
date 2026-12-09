// About me: the requests and the feedback given about the person, once released to them.
import type { WsFeedbackAboutMe } from '@pms/contracts/api';
import { DataTable, type DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istDateOf } from '../../../format.ts';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { PersonCell } from '../common/PersonCell.tsx';
import { RequestStateChip } from '../common/StateChips.tsx';
import { FEEDBACK } from '../copy.ts';
import { EmptyPanel } from './EmptyPanel.tsx';
import { requestHref } from './requestHref.ts';

export function AboutList({ rows }: { rows: readonly WsFeedbackAboutMe[] }): ReactNode {
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const columns: DataTableColumn<WsFeedbackAboutMe>[] = [
    { id: 'from', header: FEEDBACK.table.from, cell: (row) => <PersonCell person={row.requestedBy} /> },
    { id: 'type', header: FEEDBACK.table.type, cell: (row) => FEEDBACK.status.kind[row.kind] },
    { id: 'status', header: FEEDBACK.table.status, cell: (row) => <RequestStateChip state={row.state} /> },
    { id: 'when', header: FEEDBACK.table.released, cell: (row) => (row.releasedAt === null ? FEEDBACK.table.notReleased : formatDate(istDateOf(row.releasedAt), { dense: true })) },
  ];
  return (
    <DataTable
      caption={FEEDBACK.table.about}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowHref={(row) => requestHref('about', row.id)}
      density="control"
      empty={<EmptyPanel {...FEEDBACK.empty.about} onAction={() => compose.open('request')} viewOnly={viewOnly} />}
    />
  );
}
