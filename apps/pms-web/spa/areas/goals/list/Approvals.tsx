// The Team tab's "Waiting for your approval": the goals submitted to the person, each with Approve and Return. Approving
// leaves the screen at once and comes back with its message if the server refuses; returning asks for a note in a dialog.
// Manager-only, so it loads on its own. When a row leaves, focus moves to the next row, never back to the top of the page.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { Button, Card, DataTable, toast } from '@pms/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { PageEmpty } from '../../../shared/layout.tsx';
import { DashRow } from '../../_kit/dash.tsx';
import { usePaged } from '../../_kit/paging.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useOverlayTarget } from '../../../shared/useOverlayTarget.ts';
import { useWrite } from '../../../shared/write.ts';
import { GoalCell, PersonCell } from '../components/cells.tsx';
import { Refusal } from '../components/Refusal.tsx';
import { Figure } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch, updatedOn } from '../model.ts';
import { approveGoal, GOAL_READS } from '../queries.ts';
import { APPROVAL_COLUMNS } from './columns.ts';
import { focusRow, neighbourOf } from './focus.ts';
import { ReturnDialog } from './ReturnDialog.tsx';
import styles from './list.module.css';

export function Approvals({ items, search }: { items: readonly WsOkrObjectiveSummary[]; search: GoalsSearch }): ReactNode {
  const viewOnly = useViewOnly();
  const [returning, setReturning] = useState<WsOkrObjectiveSummary | null>(null);
  // the dialog stays mounted as it closes, so it fades out (the goal it showed is held while it does)
  const returnDialog = useOverlayTarget(returning);
  // approved at once on the screen: the row leaves as the press lands, and comes back if the server refuses
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const approve = useWrite(approveGoal, {
    invalidates: GOAL_READS,
    onDone: () => {
      toast.success(GOALS.approvals.approved, { description: GOALS.approvals.approvedBody });
    },
  });
  const waiting = items.filter((item) => !gone.has(item.id));
  // ten to a page, so a long wait never lengthens the page
  const paged = usePaged(waiting, 10, 'approvals');
  const shown = paged.rows;

  // the row that takes focus once the one that had it has left (null: none is waiting)
  const box = useRef<HTMLDivElement>(null);
  const next = useRef<{ id: string | null } | null>(null);
  useEffect(() => {
    if (returning !== null || next.current === null) return;
    const { id } = next.current;
    next.current = null;
    focusRow(box.current, id);
  }, [returning, shown.length, items]);

  const cells: Record<string, (goal: WsOkrObjectiveSummary) => ReactNode> = {
    goal: (goal) => <GoalCell goal={goal} />,
    owner: (goal) => <PersonCell name={goal.owner.displayName} />,
    submitted: (goal) => <Figure>{updatedOn(goal.updatedAt)}</Figure>,
    actions: (goal) => (
      <span className={styles.rowActions}>
        <Button size="sm" variant="quiet" aria-label={GOALS.approvals.returnLabel(goal.title)} onPress={() => setReturning(goal)} {...viewOnlyProps(viewOnly)}>
          {GOALS.approvals.returnIt}
        </Button>
        <Button
          size="sm"
          variant="quiet"
          aria-label={GOALS.approvals.approveLabel(goal.title)}
          data-focus-row={goal.id}
          onPress={() => {
            next.current = { id: neighbourOf(shown.map((item) => item.id), goal.id) };
            setGone((current) => new Set([...current, goal.id]));
            approve.mutate(goal.id, { onError: () => setGone((current) => new Set([...current].filter((id) => id !== goal.id))) });
          }}
          {...viewOnlyProps(viewOnly)}
        >
          {GOALS.approvals.approve}
        </Button>
      </span>
    ),
  };
  return (
    <DashRow height="panel" columns="1">
      <Card as="section" fixed icon="clipboard" heading={GOALS.approvals.title} footer={paged.pager}>
        <div ref={box} className={styles.approvals}>
          <Refusal error={approve.error} />
          <DataTable
            flush
            caption={GOALS.tableCaption.approvals}
            columns={APPROVAL_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null), ...(column.id === 'goal' ? { title: (goal: WsOkrObjectiveSummary) => goal.title } : {}) }))}
            rows={shown}
            rowKey={(goal) => goal.id}
            rowHref={(goal) => goalsHref(search, { objective: goal.id, new: undefined, parent: undefined })}
            empty={
              <PageEmpty title={GOALS.empty.approvals} level={3} />
            }
          />
        </div>
        {returnDialog.shown === undefined ? null : (
          <ReturnDialog
            key={returnDialog.key}
            goal={returnDialog.shown}
            isOpen={returnDialog.open}
            onClose={() => setReturning(null)}
            onReturned={() => {
              next.current = { id: neighbourOf(shown.map((item) => item.id), returnDialog.shown?.id ?? '') };
              setReturning(null);
            }}
          />
        )}
      </Card>
    </DashRow>
  );
}
