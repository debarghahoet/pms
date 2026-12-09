import { BarChart, Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { insightsHref } from '../../search.ts';
import { Ghost } from './Ghost.tsx';
import type { OverviewProps } from './props.ts';

const G = INSIGHTS.goals;

/** Goals by status as a bar list: each status, a bar and its count. A menu opens the people behind each status. */
export function GoalsCard({ overview, search }: OverviewProps): ReactNode {
  const g = overview?.goals;
  const open = (figure: 'goals_on_track' | 'goals_at_risk' | 'goals_off_track'): string => insightsHref(search, { figure, person: undefined });
  // ADOPT: BarList (the kit's, with "View all") in place of the bar chart's rows
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      icon="goal"
      heading={G.title}
      more={{
        label: G.more,
        items: (['goals_on_track', 'goals_at_risk', 'goals_off_track'] as const).map((figure) => ({ id: figure, label: G.see[figure], href: open(figure) })),
      }}
    >
      <Ghost ready={g !== undefined}>
        <BarChart
          label={G.chart}
          emptyText={G.empty}
          data={
            g === undefined || g.active === 0
              ? []
              : [
                  { label: G.statuses.on_track, value: g.onTrack, tone: 'positive' },
                  { label: G.statuses.at_risk, value: g.atRisk, tone: 'warning' },
                  { label: G.statuses.off_track, value: g.offTrack, tone: 'danger' },
                ]
          }
        />
      </Ghost>
    </Card>
  );
}
