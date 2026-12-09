// The page's headline figures, each one a link to the records it counts. A figure is a bar while the lists load, in the
// same boxes, so nothing moves when they arrive.
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { tabHref } from '../common/search.ts';
import { FEEDBACK } from '../copy.ts';
import type { Figures } from './figures.ts';

export interface FigureTilesProps {
  /** Null while the lists load. */
  figures: Figures | null;
  /** A manager sees the in-progress figure too. */
  manager: boolean;
}

export function FigureTiles({ figures, manager }: FigureTilesProps): ReactNode {
  const f = figures;
  const loading = f === null;
  return (
    <CardGrid columns={manager ? 4 : 3} dense>
      <Kpi
        label={FEEDBACK.tiles.toGive}
        value={f?.toGive ?? 0}
        loading={loading}
        tone={f !== null && f.dueSoon > 0 ? 'warning' : 'neutral'}
        helper={f ? FEEDBACK.tiles.dueSoon(f.dueSoon) : ''}
        href={tabHref('give')}
        linkText={FEEDBACK.tiles.openGive}
      />
      <Kpi
        label={FEEDBACK.tiles.overdue}
        value={f?.overdue ?? 0}
        loading={loading}
        tone={f !== null && f.overdue > 0 ? 'danger' : 'neutral'}
        helper={f ? (f.overdue > 0 ? FEEDBACK.tiles.overdueSome : FEEDBACK.tiles.overdueNone) : ''}
        href={tabHref('give')}
        linkText={FEEDBACK.tiles.showOverdue}
      />
      <Kpi
        label={FEEDBACK.tiles.about}
        value={f?.counts.about ?? 0}
        loading={loading}
        helper={f ? FEEDBACK.tiles.aboutReady(f.aboutReleased) : ''}
        href={tabHref('about')}
        linkText={FEEDBACK.tiles.openAbout}
      />
      {manager ? (
        <Kpi
          label={FEEDBACK.tiles.requested}
          value={f?.inProgress ?? 0}
          loading={loading}
          meter={{ value: f === null || f.invitedIn === 0 ? 0 : (f.responsesIn / f.invitedIn) * 100, label: FEEDBACK.tiles.requested }}
          helper={f ? FEEDBACK.tiles.requestedIn(f.responsesIn, f.invitedIn) : ''}
          href={`${tabHref('requested')}&status=open`}
          linkText={FEEDBACK.tiles.openRequested}
        />
      ) : null}
    </CardGrid>
  );
}
