// The person's grades from earlier cycles: the cycle, its period and the final grade.
import type { WsReviewDetail } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { formatDate } from '../../../../format.ts';
import { GradeChip } from '../../components/chips.tsx';
import { REVIEWS } from '../../copy.ts';
import { ContextBlock } from './ContextBlock.tsx';
import { Figure, FigureList } from './Figure.tsx';

const C = REVIEWS.review.context.history;

export function HistoryCard({ history, today }: { history: WsReviewDetail['history']; today: string }): ReactNode {
  return (
    <ContextBlock name={C.heading} value={history.length === 0 ? undefined : REVIEWS.review.context.count(history.length)}>
      <FigureList>
        {history.map((item) => (
          <Figure
            key={item.id}
            name={item.cycle.name}
            aside={<GradeChip label={item.finalGrade.label} tier={item.finalGrade.tier} />}
            detail={REVIEWS.period(formatDate(item.cycle.periodFrom, { dense: true, today }), formatDate(item.cycle.periodTo, { dense: true, today }))}
          />
        ))}
      </FigureList>
    </ContextBlock>
  );
}
