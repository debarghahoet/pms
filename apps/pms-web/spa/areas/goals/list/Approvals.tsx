// The Team tab's "Waiting for your approval": the goals submitted to the person, one row each. The row is the target (ui-standards 4,
// Repeat): it opens the goal, whose drawer offers Approve and Return to the approver, with the note a return needs. So the list repeats no
// buttons, and a goal that has been decided leaves it when the lists are read again. Manager-only, so it loads on its own.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { Card, DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { PageEmpty } from '../../../shared/layout.tsx';
import { DashRow } from '../../_kit/dash.tsx';
import { usePaged } from '../../_kit/paging.tsx';
import { GoalCell, PersonCell } from '../components/cells.tsx';
import { Figure } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch, updatedOn } from '../model.ts';
import { APPROVAL_COLUMNS } from './columns.ts';

const CELLS: Record<string, (goal: WsOkrObjectiveSummary) => ReactNode> = {
  goal: (goal) => <GoalCell goal={goal} />,
  owner: (goal) => <PersonCell name={goal.owner.displayName} />,
  submitted: (goal) => <Figure>{updatedOn(goal.updatedAt)}</Figure>,
};

export function Approvals({ items, search }: { items: readonly WsOkrObjectiveSummary[]; search: GoalsSearch }): ReactNode {
  // ten to a page, so a long wait never lengthens the page
  const paged = usePaged(items, 10, 'approvals');
  return (
    <DashRow height="panel" columns="1">
      <Card as="section" fixed icon="clipboard" heading={GOALS.approvals.title} footer={paged.pager}>
        <DataTable
          flush
          caption={GOALS.tableCaption.approvals}
          columns={APPROVAL_COLUMNS.map((column) => ({ ...column, cell: CELLS[column.id] ?? (() => null), ...(column.id === 'goal' ? { title: (goal: WsOkrObjectiveSummary) => goal.title } : {}) }))}
          rows={paged.rows}
          rowKey={(goal) => goal.id}
          rowHref={(goal) => goalsHref(search, { objective: goal.id, new: undefined, parent: undefined })}
          empty={<PageEmpty title={GOALS.empty.approvals} level={3} placeholder={false} />}
        />
      </Card>
    </DashRow>
  );
}
