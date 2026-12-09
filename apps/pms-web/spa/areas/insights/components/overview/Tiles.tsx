import { Delta, StatTile } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../../shared/layout.tsx';
import { INSIGHTS } from '../../copy.ts';
import { rise } from './motion.ts';
import type { OverviewProps } from './props.ts';
import { SeePeople } from './SeePeople.tsx';

/** Four tiles, each with its comparison, and the comparison is the link to the people behind it. */
export function Tiles({ overview: o, search }: OverviewProps): ReactNode {
  const loading = o === null;
  const behindGoals = o === null ? 0 : o.goals.active - o.goals.aligned;
  return (
    <CardGrid columns={4} dense>
      <StatTile
        label={INSIGHTS.tiles.goals}
        {...rise(!loading)}
        value={o?.goals.active ?? 0}
        countUp
        unit={INSIGHTS.tiles.goalsUnit(o?.goals.active ?? 0)}
        loading={loading}
        helper={o === null ? '' : o.goals.active === 0 ? INSIGHTS.tiles.noGoals : <SeePeople figure="goals_stale" search={search}>{INSIGHTS.tiles.stale(o.goals.stale)}</SeePeople>}
      />
      <StatTile
        label={INSIGHTS.tiles.aligned}
        {...rise(!loading)}
        value={o?.goals.alignedPercent ?? 0}
        countUp
        unit={INSIGHTS.tiles.percent}
        loading={loading}
        helper={o === null ? '' : o.goals.alignedPercent === null ? INSIGHTS.tiles.noGoals : <SeePeople figure="goals_unaligned" search={search}>{INSIGHTS.tiles.unaligned(behindGoals)}</SeePeople>}
      />
      <StatTile
        label={INSIGHTS.tiles.targets}
        {...rise(!loading)}
        value={o?.targets.averageAchievement ?? 0}
        countUp
        unit={INSIGHTS.tiles.percent}
        loading={loading}
        helper={o === null ? '' : o.targets.count === 0 ? INSIGHTS.tiles.noTargets : <SeePeople figure="targets_behind" search={search}>{INSIGHTS.tiles.behind(o.targets.behind, o.targets.count)}</SeePeople>}
      />
      <StatTile
        label={INSIGHTS.tiles.meetings}
        {...rise(!loading)}
        value={o?.oneOnOnes.held ?? 0}
        countUp
        unit={INSIGHTS.tiles.meetingsUnit}
        loading={loading}
        helper={
          o === null ? (
            ''
          ) : o.oneOnOnes.held === 0 && o.oneOnOnes.previousHeld === 0 ? (
            <SeePeople figure="meetings_none" search={search}>{INSIGHTS.tiles.noMeetings}</SeePeople>
          ) : (
            <SeePeople figure="meetings_held" search={search}>
              <Delta value={o.oneOnOnes.held - o.oneOnOnes.previousHeld} period={INSIGHTS.tiles.vsBefore} />
            </SeePeople>
          )
        }
      />
    </CardGrid>
  );
}
