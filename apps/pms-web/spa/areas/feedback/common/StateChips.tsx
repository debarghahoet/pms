// A request's state and a reviewer's state as chips: a word and the family's shape, never colour alone. The same look in every list,
// drawer and page of the area.
import type { WsFeedbackRequestState, WsFeedbackReviewerState } from '@pms/contracts/api';
import { StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { FEEDBACK } from '../copy.ts';
import { isOverdue } from './dates.ts';

export function RequestStateChip({ state }: { state: WsFeedbackRequestState }): ReactNode {
  return (
    <StateChip kind="feedbackRequest" state={state}>
      {FEEDBACK.status.request[state]}
    </StateChip>
  );
}

/** A reviewer's own state on a request: what they still owe, or what they gave. */
export function ReviewerStateChip({ state, requestState, dueOn }: { state: WsFeedbackReviewerState; requestState: WsFeedbackRequestState; dueOn: string | null }): ReactNode {
  if (state === 'submitted' || state === 'declined') return <StateChip kind="feedbackReviewer" state={state}>{FEEDBACK.status.reviewer[state]}</StateChip>;
  if (requestState !== 'open') return <StateChip kind="feedbackRequest" state={requestState}>{FEEDBACK.status.request[requestState]}</StateChip>;
  return isOverdue(dueOn) ? (
    <StateChip kind="feedbackReviewer" state="overdue">{FEEDBACK.status.overdue}</StateChip>
  ) : (
    <StateChip kind="feedbackReviewer" state="pending">{FEEDBACK.status.reviewer.pending}</StateChip>
  );
}

/** Whether feedback given without a request is shared with the manager of the person it is for. A kind of thing, not a state. */
export function SharingChip({ shared }: { shared: boolean }): ReactNode {
  return <StatusChip>{shared ? FEEDBACK.status.shared : FEEDBACK.status.notShared}</StatusChip>;
}
