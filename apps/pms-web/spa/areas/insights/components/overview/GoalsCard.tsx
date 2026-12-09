import { BarList, Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { count } from '../../format.ts';
import { insightsHref } from '../../search.ts';
import { Ghost } from './Ghost.tsx';
import type { OverviewProps } from './props.ts';

const G = INSIGHTS.goals;

/** Goals by status as the kit's bar list: each status, a bar and its count. A menu opens the people behind each status. */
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
        <BarList
          aria-label={G.chart}
          format={count}
          rows={[
            { id: 'on_track', label: G.statuses.on_track, value: g?.onTrack ?? 0 },
            { id: 'at_risk', label: G.statuses.at_risk, value: g?.atRisk ?? 0 },
            { id: 'off_track', label: G.statuses.off_track, value: g?.offTrack ?? 0 },
          ]}
        />
      </Ghost>
    </Card>
  );
}
