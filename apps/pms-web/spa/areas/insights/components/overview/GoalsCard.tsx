import { Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { GoalStatusBars } from '../../../../shared/status/GoalStatusBars.tsx';
import { INSIGHTS } from '../../copy.ts';
import { insightsHref } from '../../search.ts';
import { Ghost } from './Ghost.tsx';
import type { OverviewProps } from './props.ts';

const G = INSIGHTS.goals;

/** Goals by status, the bar list shared with Team: each status, a bar in its colour and its count. A menu opens the people behind each status. */
export function GoalsCard({ overview, search }: OverviewProps): ReactNode {
  const g = overview?.goals;
  const open = (figure: 'goals_on_track' | 'goals_at_risk' | 'goals_off_track'): string => insightsHref(search, { figure, person: undefined });
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      icon="goal"
      heading={G.title}
      info={G.info}
      more={{
        label: G.more,
        items: (['goals_on_track', 'goals_at_risk', 'goals_off_track'] as const).map((figure) => ({ id: figure, label: G.see[figure], href: open(figure) })),
      }}
    >
      <Ghost ready={g !== undefined}>
        <GoalStatusBars label={G.chart} labels={G.statuses} counts={{ onTrack: g?.onTrack ?? 0, atRisk: g?.atRisk ?? 0, offTrack: g?.offTrack ?? 0 }} />
      </Ghost>
    </Card>
  );
}
