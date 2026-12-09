// A request's state and a reviewer's state as chips: a word and an icon, never colour alone. The same look in every list,
// drawer and page of the area.
import type { WsFeedbackRequestState, WsFeedbackReviewerState } from '@pms/contracts/api';
import { StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { FEEDBACK } from '../copy.ts';
import { isOverdue } from './dates.ts';

const REQUEST_TONE: Record<WsFeedbackRequestState, StatusTone> = { open: 'info', closed: 'neutral', released: 'positive' };
const REQUEST_ICON = { open: 'info', closed: 'dash', released: 'check' } as const;

export function RequestStateChip({ state }: { state: WsFeedbackRequestState }): ReactNode {
  return (
    <StatusChip tone={REQUEST_TONE[state]} icon={REQUEST_ICON[state]}>
      {FEEDBACK.status.request[state]}
    </StatusChip>
  );
}

/** A reviewer's own state on a request: what they still owe, or what they gave. */
export function ReviewerStateChip({ state, requestState, dueOn }: { state: WsFeedbackReviewerState; requestState: WsFeedbackRequestState; dueOn: string | null }): ReactNode {
  if (state === 'submitted') return <StatusChip tone="positive" icon="check">{FEEDBACK.status.reviewer.submitted}</StatusChip>;
  if (state === 'declined') return <StatusChip icon="dash">{FEEDBACK.status.reviewer.declined}</StatusChip>;
  if (requestState !== 'open') return <StatusChip icon="dash">{FEEDBACK.status.request[requestState]}</StatusChip>;
  return isOverdue(dueOn) ? (
    <StatusChip tone="warning" icon="triangle">{FEEDBACK.status.overdue}</StatusChip>
  ) : (
    <StatusChip tone="info" icon="info">{FEEDBACK.status.reviewer.pending}</StatusChip>
  );
}

/** Whether feedback given without a request is shared with the manager of the person it is for. */
export function SharingChip({ shared }: { shared: boolean }): ReactNode {
  return <StatusChip icon={shared ? 'eye' : 'dash'}>{shared ? FEEDBACK.status.shared : FEEDBACK.status.notShared}</StatusChip>;
}
