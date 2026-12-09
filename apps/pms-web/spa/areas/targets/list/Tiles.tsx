// The four figures above a list. `figures` is null while loading, and the tiles keep their boxes.
import { Delta } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { TARGETS } from '../copy.ts';
import { targetsHref, type TargetsPaceFilter, type TargetsSearch } from '../model.ts';
import type { Headline } from './listModel.ts';

type Link = { href: string; linkText: string } | { href?: undefined; linkText?: undefined };

/**
 * The average achievement against the share of the period gone, then how many targets are on track, behind and due for an
 * entry, each as a share of all, and each a link to the targets behind it.
 */
export function Tiles({ figures, search }: { figures: Headline | null; search: TargetsSearch }): ReactNode {
  const loading = figures === null;
  const total = figures?.total ?? 0;
  const none = total === 0 && !loading;
  const link = (pace: TargetsPaceFilter, linkText: string): Link => (none ? {} : { href: targetsHref(search, { pace, target: undefined, do: undefined }), linkText });
  const share = (n: number): string => (none ? TARGETS.tiles.noTargets : TARGETS.tiles.share(n, total));
  const tone = (n: number | undefined, active: 'positive' | 'warning'): 'positive' | 'warning' | 'neutral' => (n !== undefined && n > 0 ? active : 'neutral');
  const average = figures?.averageAchievement ?? 0;
  const elapsed = figures?.averageElapsed ?? 0;
  return (
    <CardGrid columns={4} dense>
      <Kpi
        label={TARGETS.tiles.average}
        value={average}
        unit={TARGETS.tiles.percentUnit}
        loading={loading}
        meter={{ value: average, label: TARGETS.tiles.average }}
        helper={none ? TARGETS.tiles.noTargets : <Delta value={average - elapsed} unit={TARGETS.tiles.points} period={TARGETS.tiles.vsPace(elapsed)} />}
        href={none ? undefined : targetsHref(search, { pace: undefined, target: undefined, do: undefined })}
        linkText={TARGETS.tiles.showAll}
      />
      <Kpi label={TARGETS.tiles.onTrack} value={figures?.onTrack ?? 0} unit={TARGETS.tiles.ofTotal(total)} tone={tone(figures?.onTrack, 'positive')} helper={share(figures?.onTrack ?? 0)} loading={loading} {...link('on_track', TARGETS.tiles.showOnTrack)} />
      <Kpi label={TARGETS.tiles.behind} value={figures?.behind ?? 0} unit={TARGETS.tiles.ofTotal(total)} tone={tone(figures?.behind, 'warning')} helper={share(figures?.behind ?? 0)} loading={loading} {...link('behind', TARGETS.tiles.showBehind)} />
      <Kpi
        label={TARGETS.tiles.due}
        value={figures?.due ?? 0}
        unit={TARGETS.tiles.ofTotal(total)}
        tone={tone(figures?.due, 'warning')}
        helper={none ? TARGETS.tiles.noTargets : figures?.due === 0 ? TARGETS.tiles.noneDue : TARGETS.tiles.dueWords}
        loading={loading}
        {...link('due', TARGETS.tiles.showDue)}
      />
    </CardGrid>
  );
}
