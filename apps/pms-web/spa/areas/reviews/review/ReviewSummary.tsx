// Who and when, at the top of a review, as the kit's summary row: the person's role, their manager, the period and the two due dates. The final grade is
// the result section's, so it is not here again (ui-standards 5.3). One row across the page, above the review and the period's figures, so the part being written fits
// the screen under it.
import type { WsReviewDetail } from '@pms/contracts/api';
import { SummaryRow } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { shortDay } from '../../_kit/dates.ts';
import { REVIEWS } from '../copy.ts';

const R = REVIEWS.review.summary;

export interface ReviewSummaryProps {
  detail: WsReviewDetail;
  today: string;
}

export function ReviewSummary({ detail, today }: ReviewSummaryProps): ReactNode {
  // the person is not a column: the page's title names them (ui-standards 5.3)
  const { cycle, subject, manager } = detail;
  const dueWords = (date: string | null): string => (date === null ? REVIEWS.noDue : formatDate(date, { today }));
  return (
    <SummaryRow
      aria-label={R.heading}
      columns={[
        ...(subject.designation === null ? [] : [{ id: 'role', label: R.role, value: subject.designation }]),
        { id: 'manager', label: R.manager, value: manager?.displayName ?? R.noManager },
        { id: 'period', label: R.period, value: REVIEWS.period(shortDay(cycle.periodFrom), shortDay(cycle.periodTo)) },
        { id: 'selfDue', label: R.selfDue, value: dueWords(detail.selfDueOn) },
        { id: 'managerDue', label: R.managerDue, value: dueWords(detail.managerDueOn) },
      ]}
    />
  );
}
