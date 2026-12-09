// Given: the feedback the person gave without being asked, and whether their manager can read it.
import type { WsFeedbackGivenEntry } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { PersonCell } from '../common/PersonCell.tsx';
import { FEEDBACK } from '../copy.ts';
import { requestHref } from './requestHref.ts';
import { TableCard } from './TableCard.tsx';

export function GivenList({ rows }: { rows: readonly WsFeedbackGivenEntry[] }): ReactNode {
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const columns: DataTableColumn<WsFeedbackGivenEntry>[] = [
    { id: 'to', header: FEEDBACK.table.person, cell: (row) => <PersonCell person={row.subject} /> },
    { id: 'sharing', header: FEEDBACK.table.sharing, cell: (row) => (row.sharedWithManager ? FEEDBACK.status.shared : FEEDBACK.status.notShared) },
    { id: 'when', header: FEEDBACK.table.when, cell: (row) => formatDateTime(row.givenAt) },
  ];
  return (
    <TableCard
      heading={FEEDBACK.card.given}
      info={FEEDBACK.card.info.given}
      caption={FEEDBACK.table.given}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowHref={(row) => requestHref('given', row.id)}
      empty={{ message: FEEDBACK.empty.given.message, ...(viewOnly ? {} : { action: { label: FEEDBACK.empty.given.action, onPress: () => compose.open('feedback') } }) }}
    />
  );
}
