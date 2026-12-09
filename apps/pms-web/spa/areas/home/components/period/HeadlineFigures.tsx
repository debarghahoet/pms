// The period's four headline figures: goal progress and the goals needing a look, target achievement and the targets
// behind pace. Each carries its change against the window before (UX rule 7) and opens the records it counts (rule 11).
import type { WsHome } from '@pms/contracts/api';
import { Delta } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../../shared/layout.tsx';
import { Kpi } from '../../../_kit/Kpi.tsx';
import { HOME_PAGE } from '../../copy.ts';

const H = HOME_PAGE;

export interface HeadlineFiguresProps {
  goals: WsHome['goals'];
  targets: WsHome['targets'];
  period: WsHome['period']['key'];
}

export function HeadlineFigures({ goals, targets, period }: HeadlineFiguresProps): ReactNode {
  const vs = H.period.vs[period];
  const needingLook = goals.atRisk + goals.offTrack;
  return (
    <CardGrid columns={4} dense>
      <Kpi
        label={H.tiles.progress}
        value={goals.averageProgress}
        unit={H.tiles.percent}
        trend={goals.trend.length >= 2 ? goals.trend : undefined}
        trendLabel={H.tiles.sparkline(H.tiles.progress)}
        href="/goals?view=mine"
        linkText={H.tiles.viewGoals}
        helper={goals.progressChange === null ? H.period.noEarlier : <Delta value={goals.progressChange} unit={H.period.points} period={vs} />}
      />
      <Kpi
        label={H.tiles.atRisk}
        value={needingLook}
        unit={H.tiles.ofTotal(goals.total)}
        tone={needingLook > 0 ? 'warning' : 'neutral'}
        href="/goals?view=mine"
        linkText={H.tiles.viewGoals}
        helper={H.period.noEarlier}
      />
      <Kpi
        label={H.tiles.achievement}
        value={targets.averageAchievement}
        unit={H.tiles.percent}
        trend={targets.trend.length >= 2 ? targets.trend : undefined}
        trendLabel={H.tiles.sparkline(H.tiles.achievement)}
        href="/targets"
        linkText={H.tiles.viewTargets}
        helper={targets.achievementChange === null ? H.period.noEarlier : <Delta value={targets.achievementChange} unit={H.period.points} period={vs} />}
      />
      <Kpi
        label={H.tiles.behind}
        value={targets.behind}
        unit={H.tiles.ofTotal(targets.total)}
        tone={targets.behind > 0 ? 'warning' : 'neutral'}
        href="/targets?pace=behind"
        linkText={H.tiles.viewBehind}
        helper={targets.previousBehind === null ? H.period.noEarlier : <Delta value={targets.behind - targets.previousBehind} goodDirection="down" period={vs} />}
      />
    </CardGrid>
  );
}
