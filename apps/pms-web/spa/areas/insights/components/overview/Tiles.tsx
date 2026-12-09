import { Delta, KpiStrip } from '@pms/ui';
import type { ReactNode } from 'react';
import { Kpi } from '../../../_kit/Kpi.tsx';
import { INSIGHTS } from '../../copy.ts';
import { compactCount } from '../../format.ts';
import { type InsightsFigure } from '../../copy.ts';
import { insightsHref, type InsightsSearch } from '../../search.ts';
import type { OverviewProps } from './props.ts';

/** A figure in full, or short from seven digits ("12L"), so it keeps to its tile on a phone. */
const figure = (n: number): number | string => (n >= 1_000_000 ? compactCount(n) : n);

const open = (search: InsightsSearch, figure: InsightsFigure): string => insightsHref(search, { figure, person: undefined });

/**
 * Four figures, each one value and one line that adds a fact the value does not say (what is not updated, not aligned, behind, or
 * the change against the 30 days before). No count here has a good or bad meaning of its own, so none takes a colour; a figure
 * with people behind it is a link to them. The strip keeps its boxes while the answer loads.
 */
export function Tiles({ overview: o, search }: OverviewProps): ReactNode {
  const loading = o === null;
  const unaligned = o === null ? 0 : o.goals.active - o.goals.aligned;
  const heldNone = o !== null && o.oneOnOnes.held === 0 && o.oneOnOnes.previousHeld === 0;
  return (
    <KpiStrip aria-label={INSIGHTS.tiles.label}>
      <Kpi label={INSIGHTS.tiles.goals} value={figure(o?.goals.active ?? 0)} loading={loading} helper={o === null ? '' : o.goals.active === 0 ? INSIGHTS.tiles.noGoals : INSIGHTS.tiles.stale(o.goals.stale)} />
      <Kpi
        label={INSIGHTS.tiles.aligned}
        value={o?.goals.alignedPercent ?? null}
        {...(o?.goals.alignedPercent === null ? {} : { unit: INSIGHTS.tiles.percent })}
        loading={loading}
        helper={o === null ? '' : o.goals.alignedPercent === null ? INSIGHTS.tiles.noGoals : INSIGHTS.tiles.unaligned(unaligned)}
        {...(o === null || unaligned === 0 ? {} : { href: open(search, 'goals_unaligned'), linkText: INSIGHTS.tiles.showUnaligned })}
      />
      <Kpi
        label={INSIGHTS.tiles.targets}
        value={o?.targets.averageAchievement ?? null}
        {...(o?.targets.averageAchievement === null ? {} : { unit: INSIGHTS.tiles.percent })}
        loading={loading}
        helper={o === null ? '' : o.targets.count === 0 ? INSIGHTS.tiles.noTargets : INSIGHTS.tiles.behind(o.targets.behind, o.targets.count)}
        {...(o === null || o.targets.behind === 0 ? {} : { href: open(search, 'targets_behind'), linkText: INSIGHTS.tiles.showBehind })}
      />
      <Kpi
        label={INSIGHTS.tiles.meetings}
        value={figure(o?.oneOnOnes.held ?? 0)}
        loading={loading}
        helper={o === null ? '' : heldNone ? INSIGHTS.tiles.noMeetings : <Delta value={o.oneOnOnes.held - o.oneOnOnes.previousHeld} format={{ notation: 'compact', maximumFractionDigits: 1 }} goodDirection="up" period={INSIGHTS.tiles.vsBefore} />}
        {...(o === null ? {} : heldNone ? { href: open(search, 'meetings_none'), linkText: INSIGHTS.tiles.showNone } : { href: open(search, 'meetings_held'), linkText: INSIGHTS.tiles.showHeld })}
      />
    </KpiStrip>
  );
}
