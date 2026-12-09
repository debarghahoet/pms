// The period's goals: the average progress and each goal with its status in words, its bar, its weight and its key results.
import type { WsReviewDetail } from '@pms/contracts/api';
import { Card, ProgressBar, type ProgressTone, StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { Note } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { Figure, FigureList } from './Figure.tsx';

const C = REVIEWS.review.context;
const STATUS_TONE: Record<'on_track' | 'at_risk' | 'off_track', { chip: StatusTone; bar: ProgressTone }> = {
  on_track: { chip: 'positive', bar: 'positive' },
  at_risk: { chip: 'warning', bar: 'warning' },
  off_track: { chip: 'danger', bar: 'danger' },
};

export function GoalsCard({ goals }: { goals: WsReviewDetail['context']['goals'] }): ReactNode {
  return (
    <Card headingLevel={2} heading={C.goals.heading} description={goals.averageProgress === null ? undefined : C.goals.average}>
      {goals.objectives.length === 0 ? (
        <Note>{C.goals.none}</Note>
      ) : (
        <FigureList>
          {goals.averageProgress === null ? null : (
            <li>
              <ProgressBar label={C.goals.average} hideLabel value={goals.averageProgress} />
            </li>
          )}
          {goals.objectives.map((goal) => (
            <Figure
              key={goal.id}
              name={goal.title}
              aside={<StatusChip tone={STATUS_TONE[goal.status].chip}>{C.status[goal.status]}</StatusChip>}
              bar={<ProgressBar label={goal.title} hideLabel size="sm" tone={STATUS_TONE[goal.status].bar} value={goal.progress} />}
              detail={`${C.goals.weight(goal.weight)} · ${C.goals.keyResults(goal.keyResultCount)}`}
            />
          ))}
        </FigureList>
      )}
    </Card>
  );
}
