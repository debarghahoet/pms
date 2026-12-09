// The person's grades from earlier cycles: the cycle, its period and the final grade.
import type { WsReviewDetail } from '@pms/contracts/api';
import { Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../../format.ts';
import { GradeChip } from '../../components/chips.tsx';
import { Note } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { Figure, FigureList } from './Figure.tsx';

const C = REVIEWS.review.context.history;

export function HistoryCard({ history, today }: { history: WsReviewDetail['history']; today: string }): ReactNode {
  return (
    <Card headingLevel={2} heading={C.heading}>
      {history.length === 0 ? (
        <Note>{C.none}</Note>
      ) : (
        <FigureList>
          {history.map((item) => (
            <Figure
              key={item.id}
              name={item.cycle.name}
              aside={<GradeChip label={item.finalGrade.label} />}
              detail={REVIEWS.period(formatDate(item.cycle.periodFrom, { dense: true, today }), formatDate(item.cycle.periodTo, { dense: true, today }))}
            />
          ))}
        </FigureList>
      )}
    </Card>
  );
}
