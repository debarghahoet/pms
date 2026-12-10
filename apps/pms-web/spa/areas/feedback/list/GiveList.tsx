// To give: the requests the person was asked to answer. Each row opens the request in the drawer; the last column is
// the way straight to the response drawer (never offered while viewing as someone: their answers are not shown).
import type { WsFeedbackToGive } from '@pms/contracts/api';
import { type DataTableColumn, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { dueText } from '../common/dates.ts';
import { PersonCell } from '../common/PersonCell.tsx';
import { ReviewerStateChip } from '../common/StateChips.tsx';
import { FEEDBACK } from '../copy.ts';
import { requestHref, respondHref } from './requestHref.ts';
import { TableCard } from './TableCard.tsx';

/** What the reviewer may do next on a request: answer it, change the answers, or answer after declining. */
function answerLabel(row: WsFeedbackToGive): string | null {
  if (row.requestState !== 'open') return null;
  return row.state === 'pending' ? FEEDBACK.table.answer : row.state === 'submitted' ? FEEDBACK.table.edit : FEEDBACK.table.answerAgain;
}

export function GiveList({ rows }: { rows: readonly WsFeedbackToGive[] }): ReactNode {
  const compose = useSearchOverlay('new');
  const viewOnly = useViewOnly();
  const columns: DataTableColumn<WsFeedbackToGive>[] = [
    { id: 'about', header: FEEDBACK.table.person, cell: (row) => <PersonCell person={row.subject} /> },
    { id: 'role', header: FEEDBACK.table.role, cell: (row) => FEEDBACK.relationship[row.relationship] },
    { id: 'due', header: FEEDBACK.table.due, cell: (row) => dueText(row.dueOn) },
    { id: 'status', header: FEEDBACK.table.status, cell: (row) => <ReviewerStateChip state={row.state} requestState={row.requestState} dueOn={row.dueOn} /> },
    {
      id: 'act',
      header: FEEDBACK.table.open,
      hideHeader: true,
      align: 'end',
      cell: (row) => {
        const label = answerLabel(row);
        // the link's name says whom it is for: a column of identical "Give feedback" links tells a screen reader nothing
        return label === null || viewOnly ? null : (
          <Link variant="standalone" href={respondHref(row.requestId)} aria-label={FEEDBACK.table.answerFor(label, row.subject.displayName)}>
            {label}
          </Link>
        );
      },
    },
  ];
  return (
    <TableCard
      heading={FEEDBACK.card.give}
      info={FEEDBACK.card.info.give}
      caption={FEEDBACK.table.give}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.requestId}
      rowHref={(row) => requestHref('give', row.requestId)}
      empty={{ message: FEEDBACK.empty.give.message, ...(viewOnly ? {} : { action: { label: FEEDBACK.empty.give.action, onPress: () => compose.open('feedback') } }) }}
    />
  );
}
