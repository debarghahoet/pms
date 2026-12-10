// Who and when, at the top of a review, as the kit's summary row: the person, their manager, the period, the two due dates and, once
// it may be seen, the final grade. One row across the page, above the review and the period's figures, so the part being written fits
// the screen under it.
import type { WsReviewDetail } from '@pms/contracts/api';
import { SummaryRow } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { shortDay } from '../../_kit/dates.ts';
import { GradeChip } from '../components/chips.tsx';
import { REVIEWS } from '../copy.ts';
import { labelOf, tierOf } from '../model.ts';

const R = REVIEWS.review.summary;

export interface ReviewSummaryProps {
  detail: WsReviewDetail;
  today: string;
  /** The final grade is shown to this viewer now. */
  finalVisible: boolean;
}

export function ReviewSummary({ detail, today, finalVisible }: ReviewSummaryProps): ReactNode {
  const { cycle, subject, manager } = detail;
  const dueWords = (date: string | null): string => (date === null ? REVIEWS.noDue : formatDate(date, { today }));
  return (
    <SummaryRow
      aria-label={R.heading}
      columns={[
        { id: 'person', label: R.person, value: subject.displayName },
        ...(subject.designation === null ? [] : [{ id: 'role', label: R.role, value: subject.designation }]),
        { id: 'manager', label: R.manager, value: manager?.displayName ?? R.noManager },
        { id: 'period', label: R.period, value: REVIEWS.period(shortDay(cycle.periodFrom), shortDay(cycle.periodTo)) },
        { id: 'selfDue', label: R.selfDue, value: dueWords(detail.selfDueOn) },
        { id: 'managerDue', label: R.managerDue, value: dueWords(detail.managerDueOn) },
        ...(finalVisible ? [{ id: 'grade', label: R.grade, value: <GradeChip label={labelOf(cycle.gradeScale, detail.finalGrade)} tier={tierOf(cycle.gradeScale, detail.finalGrade)} /> }] : []),
      ]}
    />
  );
}
