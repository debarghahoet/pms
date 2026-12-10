// The period's goals: the average progress and each goal with its status in words, its bar, its weight and its key results.
import type { WsReviewDetail } from '@pms/contracts/api';
import { ProgressBar, type ProgressTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { REVIEWS } from '../../copy.ts';
import { ContextBlock } from './ContextBlock.tsx';
import { Figure, FigureList } from './Figure.tsx';
import { StateChip } from '../../../../shared/status/StateChip.tsx';

const C = REVIEWS.review.context;
const BAR_TONE: Record<'on_track' | 'at_risk' | 'off_track', ProgressTone> = { on_track: 'positive', at_risk: 'warning', off_track: 'danger' };

export function GoalsCard({ goals }: { goals: WsReviewDetail['context']['goals'] }): ReactNode {
  // goals set without weights have none to show, and the average counts each equally: "0% of goals" on every one would say they count for nothing
  const weighted = goals.objectives.some((goal) => goal.weight > 0);
  return (
    <ContextBlock name={C.goals.heading} value={goals.objectives.length === 0 || goals.averageProgress === null ? undefined : C.averageValue(goals.averageProgress)}>
      <FigureList>
        {goals.objectives.map((goal) => (
          <Figure
            key={goal.id}
            name={goal.title}
            aside={<StateChip kind="progress" state={goal.status}>{C.status[goal.status]}</StateChip>}
            bar={<ProgressBar label={goal.title} hideLabel size="sm" tone={BAR_TONE[goal.status]} value={goal.progress} />}
            detail={weighted ? `${C.goals.weight(goal.weight)} · ${C.goals.keyResults(goal.keyResultCount)}` : C.goals.keyResults(goal.keyResultCount)}
          />
        ))}
      </FigureList>
    </ContextBlock>
  );
}
