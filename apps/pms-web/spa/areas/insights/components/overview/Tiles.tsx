import { KpiStripItem, KpiStrip } from '@pms/ui';
import type { ReactNode } from 'react';
import { averageTone } from '../../../../shared/status/kpiTone.ts';
import { INSIGHTS } from '../../copy.ts';
import { type InsightsFigure } from '../../copy.ts';
import { compactCount } from '../../format.ts';
import { insightsHref, type InsightsSearch } from '../../search.ts';
import type { OverviewProps } from './props.ts';

/** A figure in full, or short from seven digits ("12L"), so it keeps to its tile on a phone. */
const figure = (n: number): number | string => (n >= 1_000_000 ? compactCount(n) : n);

const open = (search: InsightsSearch, to: InsightsFigure): string => insightsHref(search, { figure: to, person: undefined });

/**
 * Four figures, each one value and one line that adds a fact the value does not say (what is not updated, not aligned, how many targets
 * the average is over, or the change against the 30 days before, which the kit's `delta` colours by meaning: more one-on-ones is good). No count here has a
 * good or bad meaning of its own, so none takes a colour, except the average achievement, which is coloured by pace as on the Targets page; a figure with people behind it is a link to them. The strip keeps its boxes
 * while the answer loads, and each figure's definition is in its info tip.
 */
export function Tiles({ overview: o, search }: OverviewProps): ReactNode {
  const loading = o === null;
  const unaligned = o === null ? 0 : o.goals.active - o.goals.aligned;
  const noneAligned = o !== null && o.goals.alignedPercent === 0 && o.goals.active > 0;
  const heldNone = o !== null && o.oneOnOnes.held === 0 && o.oneOnOnes.previousHeld === 0;
  return (
    <KpiStrip aria-label={INSIGHTS.tiles.label}>
      <KpiStripItem label={INSIGHTS.tiles.goals} info={INSIGHTS.tiles.goalsInfo} value={figure(o?.goals.active ?? 0)} {...(typeof figure(o?.goals.active ?? 0) === 'number' ? { countUp: true } : {})} loading={loading} helper={o === null ? '' : o.goals.active === 0 ? INSIGHTS.tiles.noGoals : INSIGHTS.tiles.stale(o.goals.stale, o.goals.active)} />
      <KpiStripItem
        label={INSIGHTS.tiles.aligned}
        info={INSIGHTS.tiles.alignedInfo}
        value={o?.goals.alignedPercent ?? '—'}
        {...(o?.goals.alignedPercent === null || o === null ? {} : { unit: noneAligned ? INSIGHTS.tiles.ofActive(o.goals.active) : INSIGHTS.tiles.percent, countUp: true })}
        loading={loading}
        // none aligned reads "0 of 21", which already says how many are not: no second line for it
        helper={o === null || noneAligned ? '' : o.goals.alignedPercent === null ? INSIGHTS.tiles.noGoals : INSIGHTS.tiles.unaligned(unaligned)}
        {...(o === null || unaligned === 0 ? {} : { href: open(search, 'goals_unaligned'), linkText: INSIGHTS.tiles.showUnaligned })}
      />
      <KpiStripItem
        label={INSIGHTS.tiles.targets}
        info={INSIGHTS.tiles.targetsInfo}
        value={o?.targets.averageAchievement ?? '—'}
        // the same colour as the Targets page gives the same figure: judged against the share of the periods gone
        tone={o === null ? undefined : averageTone(o.targets.averageAchievement, o.targets.averageElapsed)}
        {...(o?.targets.averageAchievement === null || o === null ? {} : { unit: INSIGHTS.tiles.percent, countUp: true })}
        loading={loading}
        helper={o === null ? '' : o.targets.count === 0 ? INSIGHTS.tiles.noTargets : INSIGHTS.tiles.across(o.targets.count)}
        {...(o === null || o.targets.behind === 0 ? {} : { href: open(search, 'targets_behind'), linkText: INSIGHTS.tiles.showBehind })}
      />
      <KpiStripItem
        label={INSIGHTS.tiles.meetings}
        info={INSIGHTS.tiles.meetingsInfo}
        value={figure(o?.oneOnOnes.held ?? 0)}
        {...(typeof figure(o?.oneOnOnes.held ?? 0) === 'number' ? { countUp: true } : {})}
        loading={loading}
        {...(o === null ? { helper: '' } : heldNone ? { helper: INSIGHTS.tiles.noMeetings } : { delta: { value: o.oneOnOnes.held - o.oneOnOnes.previousHeld, period: INSIGHTS.tiles.vsBefore, format: { notation: 'compact' as const, maximumFractionDigits: 1 } }, goodDirection: 'up' as const })}
        {...(o === null ? {} : heldNone ? { href: open(search, 'meetings_none'), linkText: INSIGHTS.tiles.showNone } : { href: open(search, 'meetings_held'), linkText: INSIGHTS.tiles.showHeld })}
      />
    </KpiStrip>
  );
}
