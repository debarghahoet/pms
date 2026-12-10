// The three figures above the list: the next meeting, the action items still open and the meetings held in the last
// 30 days, each with its comparison. The skeleton shares them, so the loading page stands in the same boxes. They only read;
// the tabs below choose. No figure here is good or bad on its own, so the values stay in the neutral ink. Each tile's line is one line at a
// phone's tile width (a name that does not fit fades out), so the tiles stay 136 high and their figures share a baseline.
import type { WsMeetingFigures } from '@pms/contracts/api';
import { KpiStrip, KpiStripItem } from '@pms/ui';
import type { ReactNode } from 'react';
import { daysBetween } from '../../../format.ts';
import { ONE_ON_ONES } from '../copy.ts';
import { meetingHref, otherPerson } from '../model.ts';
import styles from './components.module.css';

/** The words for how far off a day is: "Today", "Tomorrow", "In 5 days". */
function whenWords(date: string, today: string): string {
  const days = daysBetween(today, date);
  if (days <= 0) return ONE_ON_ONES.tiles.today;
  return days === 1 ? ONE_ON_ONES.tiles.tomorrow : ONE_ON_ONES.tiles.inDays(days);
}

export interface TilesProps {
  /** Null while loading: the tiles keep their boxes. */
  figures: WsMeetingFigures | null;
  today: string;
  me: string;
}

export function Tiles({ figures, today, me }: TilesProps): ReactNode {
  const loading = figures === null;
  const next = figures?.next ?? null;
  const held = figures?.completedLast30 ?? 0;
  const before = figures?.completedPrevious30 ?? 0;
  const overdue = figures?.overdueActionItems ?? 0;
  const t = ONE_ON_ONES.tiles;
  return (
    <KpiStrip aria-label={t.label}>
      <KpiStripItem
        label={t.next}
        info={t.nextInfo}
        value={next === null ? t.nextNone : whenWords(next.scheduledOn, today)}
        loading={loading}
        helper={next === null ? t.nextEmpty : <span className={styles.oneLine}>{t.nextWith(otherPerson(next, me).displayName, next.startTime === null ? null : ONE_ON_ONES.time(next.startTime))}</span>}
        {...(next === null ? {} : { href: meetingHref(next.id), linkText: t.openNext })}
      />
      <KpiStripItem
        label={t.actions}
        info={t.actionsInfo}
        value={figures?.openActionItems ?? 0}
        countUp
        unit={t.actionsUnit}
        loading={loading}
        helper={overdue > 0 ? t.overdue(overdue) : t.noneOverdue}
      />
      <KpiStripItem
        label={t.completed}
        info={t.completedInfo}
        value={held}
        countUp
        loading={loading}
        {...(before === 0 ? { helper: t.noEarlier } : { delta: { value: held - before, period: t.vsEarlier } })}
      />
    </KpiStrip>
  );
}
