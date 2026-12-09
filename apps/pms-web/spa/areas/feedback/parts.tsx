// What the area's screens and skeletons share: chips, labels, dates and the person cell. In the eager bundle with the
// skeleton, so it imports only the kit, the formatters and the copy.
import type { WsFeedbackRequestState, WsFeedbackReviewerState, WsPerson } from '@pms/contracts/api';
import { Avatar, StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istDateOf, istToday } from '../../format.ts';
import { FEEDBACK } from './copy.ts';
import styles from './feedback.module.css';

const DAY_MS = 86_400_000;

/** A business date `days` from `date` (IST dates have no zone, so UTC arithmetic on the calendar date is exact). */
export const addDaysTo = (date: string, days: number): string => istDateOf(Date.parse(date) + days * DAY_MS);

/** A due date for a list: dense, and "No due date" for none. */
export const dueText = (dueOn: string | null): string => (dueOn === null ? FEEDBACK.table.noDue : formatDate(dueOn, { dense: true }));

export const isOverdue = (dueOn: string | null, today: string = istToday()): boolean => dueOn !== null && dueOn < today;

const REQUEST_TONE: Record<WsFeedbackRequestState, StatusTone> = { open: 'info', closed: 'neutral', released: 'positive' };

export function RequestStateChip({ state }: { state: WsFeedbackRequestState }): ReactNode {
  return (
    <StatusChip tone={REQUEST_TONE[state]} icon={state === 'released' ? 'check' : state === 'closed' ? 'dash' : 'info'}>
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

/** A person and, under them, one muted line: a request's title, a designation. The same boxes everywhere it is used. */
export function PersonCell({ person, sub }: { person: Pick<WsPerson, 'displayName'>; sub?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={person.displayName} size="md" />
      <span className={styles.personWords}>
        <span className={styles.personName}>{person.displayName}</span>
        {sub ? <span className={styles.personSub}>{sub}</span> : null}
      </span>
    </span>
  );
}

/** `errorMessage` for a kit field, only when there is one (the kit's props take no explicit undefined). */
export const fieldError = (message: string | undefined): { errorMessage: string } | Record<never, never> => (message === undefined ? {} : { errorMessage: message });
