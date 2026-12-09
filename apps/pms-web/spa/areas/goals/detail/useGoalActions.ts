// The writes a goal's drawer makes outside its forms: submit for approval, approve, close, reopen, cancel or withdraw, and
// remove a key result. Each ends with a toast; the drawer decides what closes (`closeConfirm`, `closeDrawer`).
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { useCallback } from 'react';
import { useWrite, writeMessage } from '../../../shared/write.ts';
import { GOALS } from '../copy.ts';
import { approveGoal, changeGoalState, GOAL_READS, removeKeyResult, submitGoal } from '../queries.ts';

export interface GoalActionCallbacks {
  /** A state change or a removal is done: close its confirmation. */
  closeConfirm: () => void;
  /** The goal was cancelled or withdrawn, so it is no longer there to show. */
  closeDrawer: () => void;
}

export function useGoalActions(detail: WsOkrObjectiveDetail | null, { closeConfirm, closeDrawer }: GoalActionCallbacks) {
  const submit = useWrite(submitGoal, {
    invalidates: GOAL_READS,
    onDone: () => {
      toast.success(GOALS.actions.submitted, { description: GOALS.actions.submittedBody });
    },
  });
  const approve = useWrite(approveGoal, {
    invalidates: GOAL_READS,
    onDone: () => {
      toast.success(GOALS.approvals.approved, { description: GOALS.approvals.approvedBody });
    },
  });
  const changeState = useWrite(changeGoalState, {
    invalidates: GOAL_READS,
    onDone: (_data, { state }) => {
      closeConfirm();
      if (state === 'active') toast.success(GOALS.confirm.reopen.done);
      else if (state === 'closed') toast.success(GOALS.confirm.close.done);
      else {
        toast.success(detail?.objective.state === 'draft' ? GOALS.confirm.withdraw.done : GOALS.confirm.cancel.done);
        closeDrawer();
      }
    },
  });
  const removeKr = useWrite(removeKeyResult, {
    invalidates: GOAL_READS,
    onDone: () => {
      closeConfirm();
      toast.success(GOALS.confirm.removeKr.done);
    },
  });
  /** Another goal starts with no refusal left over from the one before. */
  const { reset: resetSubmit } = submit;
  const { reset: resetApprove } = approve;
  const { reset: resetState } = changeState;
  const { reset: resetRemove } = removeKr;
  /** A confirmation opens with no refusal left over from the one before. */
  const resetConfirm = useCallback((): void => {
    resetState();
    resetRemove();
  }, [resetState, resetRemove]);
  const reset = useCallback((): void => {
    resetSubmit();
    resetApprove();
    resetState();
    resetRemove();
  }, [resetSubmit, resetApprove, resetState, resetRemove]);
  /** The first refusal that has something to say, for the drawer to show once. */
  const error = [changeState.error, removeKr.error, submit.error, approve.error].find((candidate) => writeMessage(candidate) !== null) ?? null;
  /** The refusal of what the confirmation asked, for the confirmation to show beside its own buttons. */
  const confirmError = [changeState.error, removeKr.error].find((candidate) => writeMessage(candidate) !== null) ?? null;
  return { submit, approve, changeState, removeKr, reset, resetConfirm, error, confirmError };
}
