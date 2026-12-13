// To give: the requests the person was asked to answer. The row is the target: it opens the response drawer (and the request's details when it
// can no longer be answered, or while viewing as someone, whose answers are not shown), so no row repeats a labelled button. The row link's name says
// what it does and for whom ("Give feedback for Report A1"): the verb is read to a screen reader ahead of the name that is shown.
import type { WsFeedbackToGive } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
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
  const viewOnly = useViewOnly();
  /** What the row does: answer it, change the answers, or answer after declining; none once the request is closed, and none while viewing as someone. */
  const actionOf = (row: WsFeedbackToGive): string | null => (viewOnly ? null : answerLabel(row));
  const columns: DataTableColumn<WsFeedbackToGive>[] = [
    {
      id: 'about',
      header: FEEDBACK.table.person,
      cell: (row) => {
        const action = actionOf(row);
        return (
          <>
            {action === null ? null : <VisuallyHidden elementType="span">{FEEDBACK.table.answerLead(action)}</VisuallyHidden>}
            <PersonCell person={row.subject} />
          </>
        );
      },
    },
    { id: 'role', header: FEEDBACK.table.role, cell: (row) => FEEDBACK.relationship[row.relationship] },
    { id: 'due', header: FEEDBACK.table.due, cell: (row) => dueText(row.dueOn) },
    { id: 'status', header: FEEDBACK.table.status, cell: (row) => <ReviewerStateChip state={row.state} requestState={row.requestState} dueOn={row.dueOn} /> },
  ];
  return (
    <TableCard
      heading={FEEDBACK.card.give}
      info={FEEDBACK.card.info.give}
      caption={FEEDBACK.table.give}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.requestId}
      rowHref={(row) => (actionOf(row) === null ? requestHref('give', row.requestId) : respondHref(row.requestId))}
      empty={{ message: FEEDBACK.empty.give.message }}
    />
  );
}
