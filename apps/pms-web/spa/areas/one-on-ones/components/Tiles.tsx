// The three figures above the list: the next meeting, the action items still open and the meetings held in the last
// 30 days, each with its comparison and the way to the records behind it. The skeleton shares them, so the loading
// page stands in the same boxes.
import type { WsMeetingFigures } from '@pms/contracts/api';
import { Delta } from '@pms/ui';
import type { ReactNode } from 'react';
import { daysBetween } from '../../../format.ts';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { listHref, meetingHref, otherPerson, whenOf } from '../model.ts';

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
  /** An administrator viewing as someone cannot schedule, so the first tile does not point at the form. */
  viewOnly?: boolean;
}

export function Tiles({ figures, today, me, viewOnly = false }: TilesProps): ReactNode {
  const loading = figures === null;
  const next = figures?.next ?? null;
  const held = figures?.completedLast30 ?? 0;
  const before = figures?.completedPrevious30 ?? 0;
  const overdue = figures?.overdueActionItems ?? 0;
  const nextLink = next !== null ? { href: meetingHref(next.id), linkText: ONE_ON_ONES.tiles.openNext } : viewOnly ? {} : { href: listHref({ schedule: 'new' }), linkText: ONE_ON_ONES.tiles.scheduleOne };
  return (
    <CardGrid columns={3} dense>
      <Kpi
        label={ONE_ON_ONES.tiles.next}
        value={next === null ? ONE_ON_ONES.tiles.nextNone : whenWords(next.scheduledOn, today)}
        loading={loading}
        helper={next === null ? ONE_ON_ONES.tiles.nextEmpty : ONE_ON_ONES.tiles.nextWith(otherPerson(next, me).displayName, whenOf(next, today))}
        {...nextLink}
      />
      <Kpi
        label={ONE_ON_ONES.tiles.actions}
        value={figures?.openActionItems ?? 0}
        unit={ONE_ON_ONES.tiles.actionsUnit}
        tone={overdue > 0 ? 'warning' : 'neutral'}
        loading={loading}
        helper={overdue > 0 ? ONE_ON_ONES.tiles.overdue(overdue) : ONE_ON_ONES.tiles.noneOverdue}
        href={listHref({ tab: 'actions' })}
        linkText={ONE_ON_ONES.tiles.showActions}
      />
      <Kpi
        label={ONE_ON_ONES.tiles.completed}
        value={held}
        loading={loading}
        helper={before === 0 ? ONE_ON_ONES.tiles.noEarlier : <Delta value={held - before} period={ONE_ON_ONES.tiles.vsEarlier} />}
        href={listHref({ tab: 'past' })}
        linkText={ONE_ON_ONES.tiles.showPast}
      />
    </CardGrid>
  );
}
