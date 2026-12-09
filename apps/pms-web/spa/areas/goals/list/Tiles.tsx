// The four figures above a list. Each is a link to the goals behind it, and `summary` null keeps their boxes while loading
// (the skeleton draws the same tiles).
import type { WsOkrList, WsOkrStatus } from '@pms/contracts/api';
import { Delta } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';

export interface TilesProps {
  summary: WsOkrList['summary'] | null;
  previous: WsOkrList['previous'] | undefined;
  search: GoalsSearch;
  /**
   * What a manager has waiting for approval: a number, null while it loads or when it could not be read, and undefined for
   * someone who approves nothing (their fourth figure is the goals off track).
   */
  waiting: number | null | undefined;
}

/**
 * The average progress against the quarter before, the goals on track and at risk as a share of all, and, for a manager,
 * what waits for their approval (for everyone else, the goals off track).
 */
export function Tiles({ summary, previous, search, waiting }: TilesProps): ReactNode {
  const loading = summary === null;
  const total = summary?.total ?? 0;
  const goalsWith = (status: WsOkrStatus | undefined): string => goalsHref(search, { status, objective: undefined, new: undefined, parent: undefined });
  const share = (n: number): string => GOALS.tiles.share(n, total);
  const offTrack = summary?.offTrack ?? 0;
  return (
    <CardGrid columns={4} dense>
      <Kpi
        label={GOALS.tiles.average}
        value={summary?.averageProgress ?? 0}
        unit={GOALS.units.percent}
        loading={loading}
        meter={{ value: summary?.averageProgress ?? 0, label: GOALS.tiles.average }}
        helper={
          previous === null || previous === undefined || previous.total === 0 || summary === null ? (
            GOALS.tiles.noEarlier
          ) : (
            <Delta value={summary.averageProgress - previous.averageProgress} unit={GOALS.tiles.points} period={GOALS.tiles.vsLast} />
          )
        }
        href={goalsWith(undefined)}
        linkText={GOALS.tiles.showAll}
      />
      <Kpi
        label={GOALS.tiles.onTrack}
        value={summary?.onTrack ?? 0}
        unit={GOALS.tiles.ofTotal(total)}
        tone={summary !== null && summary.onTrack > 0 ? 'positive' : 'neutral'}
        loading={loading}
        helper={share(summary?.onTrack ?? 0)}
        href={goalsWith('on_track')}
        linkText={GOALS.tiles.showOnTrack}
      />
      <Kpi
        label={GOALS.tiles.atRisk}
        value={summary?.atRisk ?? 0}
        unit={GOALS.tiles.ofTotal(total)}
        tone={summary !== null && summary.atRisk > 0 ? 'warning' : 'neutral'}
        loading={loading}
        helper={offTrack > 0 && waiting !== undefined ? GOALS.tiles.plusOff(offTrack) : share(summary?.atRisk ?? 0)}
        href={goalsWith('at_risk')}
        linkText={GOALS.tiles.showAtRisk}
      />
      {waiting === undefined ? (
        <Kpi
          label={GOALS.tiles.offTrack}
          value={offTrack}
          unit={GOALS.tiles.ofTotal(total)}
          tone={summary !== null && offTrack > 0 ? 'danger' : 'neutral'}
          loading={loading}
          helper={share(offTrack)}
          href={goalsWith('off_track')}
          linkText={GOALS.tiles.showOffTrack}
        />
      ) : (
        <Kpi
          label={GOALS.tiles.waiting}
          value={waiting}
          unit={GOALS.tiles.goalsUnit}
          tone={waiting !== null && waiting > 0 ? 'warning' : 'neutral'}
          loading={loading}
          helper={waiting === null ? GOALS.tiles.waitingFailed : waiting > 0 ? GOALS.tiles.waitingSome : GOALS.tiles.waitingNone}
          href={goalsHref(search, { view: 'team', status: undefined, objective: undefined, new: undefined, parent: undefined })}
          linkText={GOALS.tiles.reviewThem}
        />
      )}
    </CardGrid>
  );
}
