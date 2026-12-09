// The four figures above a list. `figures` is null while loading, and the tiles keep their boxes.
import { Delta, KpiStrip } from '@pms/ui';
import type { ReactNode } from 'react';
import { averageTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { TARGETS } from '../copy.ts';
import { targetsHref, type TargetsPaceFilter, type TargetsSearch } from '../model.ts';
import type { Headline } from './listModel.ts';

type Link = { href: string; linkText: string } | { href?: undefined; linkText?: undefined };

/**
 * The average achievement against the share of the period gone, then how many targets are on track, behind and due for an
 * entry, each "3 of 4", and each a link to the targets behind it. One value to a tile: nothing under it says the same again.
 */
export function Tiles({ figures, search }: { figures: Headline | null; search: TargetsSearch }): ReactNode {
  const loading = figures === null;
  const total = figures?.total ?? 0;
  const none = total === 0 && !loading;
  const link = (pace: TargetsPaceFilter, linkText: string): Link => (none ? {} : { href: targetsHref(search, { pace, target: undefined, do: undefined }), linkText });
  const tone = (n: number | undefined, active: 'positive' | 'warning'): 'positive' | 'warning' | 'neutral' => (n !== undefined && n > 0 ? active : 'neutral');
  const average = figures?.averageAchievement ?? 0;
  const elapsed = figures?.averageElapsed ?? 0;
  return (
    <KpiStrip>
      <Kpi
        label={TARGETS.tiles.average}
        value={average}
        unit={TARGETS.tiles.percentUnit}
        tone={none || figures === null ? undefined : averageTone(average, figures.averageElapsed)}
        loading={loading}
        helper={none ? TARGETS.tiles.noTargets : <Delta value={average - elapsed} unit={TARGETS.tiles.points} period={TARGETS.tiles.vsPace(elapsed)} />}
        href={none ? undefined : targetsHref(search, { pace: undefined, target: undefined, do: undefined })}
        linkText={TARGETS.tiles.showAll}
      />
      <Kpi label={TARGETS.tiles.onTrack} value={figures?.onTrack ?? 0} unit={TARGETS.tiles.ofTotal(total)} tone={tone(figures?.onTrack, 'positive')} helper="" loading={loading} {...link('on_track', TARGETS.tiles.showOnTrack)} />
      <Kpi label={TARGETS.tiles.behind} value={figures?.behind ?? 0} unit={TARGETS.tiles.ofTotal(total)} tone={tone(figures?.behind, 'warning')} helper="" loading={loading} {...link('behind', TARGETS.tiles.showBehind)} />
      <Kpi
        label={TARGETS.tiles.due}
        value={figures?.due ?? 0}
        unit={TARGETS.tiles.ofTotal(total)}
        tone={tone(figures?.due, 'warning')}
        helper=""
        loading={loading}
        {...link('due', TARGETS.tiles.showDue)}
      />
    </KpiStrip>
  );
}
