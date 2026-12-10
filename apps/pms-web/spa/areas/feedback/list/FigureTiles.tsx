// The page's headline figures: what is owed, what is late, what is waiting to be read and, for a manager, how many answers are in.
// A figure is a bar while the lists load, in the same boxes, so nothing moves when they arrive. They only read; the tabs choose.
import { KpiStrip, KpiStripItem } from '@pms/ui';
import type { ReactNode } from 'react';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { FEEDBACK } from '../copy.ts';
import type { Figures } from './figures.ts';

export interface FigureTilesProps {
  /** Null while the lists load. */
  figures: Figures | null;
  /** A manager sees the responses figure too. */
  manager: boolean;
}

export function FigureTiles({ figures, manager }: FigureTilesProps): ReactNode {
  const f = figures;
  const loading = f === null;
  const t = FEEDBACK.tiles;
  return (
    <KpiStrip aria-label={t.label}>
      <KpiStripItem label={t.toGive} info={t.toGiveInfo} value={f?.toGive ?? 0} countUp loading={loading} helper={f ? t.dueSoon(f.dueSoon, f.toGive) : ''} />
      <KpiStripItem label={t.overdue} info={t.overdueInfo} value={f?.overdue ?? 0} countUp loading={loading} tone={countTone('overdue', f?.overdue)} helper={f ? (f.overdue > 0 ? t.overdueSome : t.overdueNone) : ''} />
      <KpiStripItem label={t.about} info={t.aboutInfo} value={f?.counts.about ?? 0} countUp loading={loading} helper={f ? t.aboutReady(f.aboutReleased, f.counts.about) : ''} />
      {manager ? <KpiStripItem label={t.requested} info={t.requestedInfo} value={f?.responsesIn ?? 0} countUp {...((f?.invitedIn ?? 0) === 0 ? {} : { unit: t.of(f?.invitedIn ?? 0) })} loading={loading} helper={f ? t.requestedOpen(f.inProgress) : ''} /> : null}
    </KpiStrip>
  );
}
