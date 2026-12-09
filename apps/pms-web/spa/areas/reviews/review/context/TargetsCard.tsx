// The period's quantitative targets: each metric with its achievement as a bar and in words, and the figures behind it.
import type { WsReviewDetail } from '@pms/contracts/api';
import { Card, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted, Note } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { Figure, FigureList } from './Figure.tsx';
import { formatThousandths } from './figures.ts';

const C = REVIEWS.review.context.targets;

export function TargetsCard({ targets }: { targets: WsReviewDetail['context']['targets'] }): ReactNode {
  return (
    <Card headingLevel={2} heading={C.heading}>
      {targets.length === 0 ? (
        <Note>{C.none}</Note>
      ) : (
        <FigureList>
          {targets.map((target) => (
            <Figure
              key={target.id}
              name={target.metricName}
              aside={<Muted>{target.periodLabel}</Muted>}
              bar={<ProgressBar label={target.metricName} hideLabel size="sm" value={Math.min(100, target.achievementPercent)} valueText={`${target.achievementPercent}%`} />}
              detail={target.actualValue === null ? C.noEntries : `${formatThousandths(target.unit, target.actualValue)} ${C.of(formatThousandths(target.unit, target.targetValue))}`}
            />
          ))}
        </FigureList>
      )}
    </Card>
  );
}
