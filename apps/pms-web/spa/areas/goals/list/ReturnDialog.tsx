// Return a goal from the approvals list: a dialog over the list with a required note. Never over a drawer, so it is the only
// overlay open. The list keeps it mounted and drives `isOpen`, so it fades out as it closes; each opening is keyed, so it starts
// with no note and no refusal left over.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { Button, Dialog, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWrite } from '../../../shared/write.ts';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { ReturnNoteField } from '../forms/ReturnNoteField.tsx';
import { returnNoteError } from '../forms/validation.ts';
import { GOAL_READS, returnGoal } from '../queries.ts';

export interface ReturnDialogProps {
  goal: WsOkrObjectiveSummary;
  isOpen: boolean;
  /** Closed without returning it (Cancel, Escape, a press outside). */
  onClose: () => void;
  /** The goal was returned, and the lists have been read again. */
  onReturned: () => void;
}

export function ReturnDialog({ goal, isOpen, onClose, onReturned }: ReturnDialogProps): ReactNode {
  const viewOnly = useViewOnly();
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const giveBack = useWrite(returnGoal, {
    invalidates: GOAL_READS,
    onDone: () => {
      toast.success(GOALS.approvals.returnedToast, { description: GOALS.approvals.returnedBody });
      onReturned();
    },
  });
  const error = returnNoteError(note, tried);
  const send = (): void => {
    setTried(true);
    if (returnNoteError(note, true) === undefined) giveBack.mutate({ id: goal.id, note: note.trim() });
  };
  return (
    <Dialog
      variant="form"
      title={GOALS.approvals.returnTitle}
      description={`${GOALS.approvals.returnBody} ${GOALS.approvals.returnGoal(goal.title)}`}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isKeyboardDismissDisabled={giveBack.isPending}
      actions={
        <>
          <Button slot="close">{GOALS.approvals.cancel}</Button>
          <Button variant="primary" isPending={giveBack.isPending} pendingLabel={GOALS.approvals.returning} {...viewOnlyProps(viewOnly)} onPress={send}>
            {GOALS.approvals.returnConfirm}
          </Button>
        </>
      }
    >
      <ReturnNoteField value={note} onChange={setNote} error={error} />
      <Refusal error={giveBack.error} />
    </Dialog>
  );
}
