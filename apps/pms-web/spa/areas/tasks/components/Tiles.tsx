// My tasks' figures, shared by the page and its skeleton so both have the same boxes: how many tasks are overdue, due
// this week and later. Eager (the skeleton imports it), so it stays small.
import type { Task } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { TASKS } from '../copy.ts';
import { groupOf } from '../model.ts';
import { tasksHref } from '../route.ts';

/** The three figures above the list. `tasks` is null while it loads, and the tiles keep their boxes. */
export function Tiles({ tasks, today }: { tasks: readonly Task[] | null; today: string }): ReactNode {
  const loading = tasks === null;
  const count = (key: 'overdue' | 'thisWeek' | 'later'): number => (tasks ?? []).filter((task) => groupOf(task, today) === key).length;
  const overdue = count('overdue');
  const week = count('thisWeek');
  const later = count('later');
  const total = tasks?.length ?? 0;
  return (
    <CardGrid columns={3} dense>
      <Kpi label={TASKS.tiles.overdue} value={overdue} loading={loading} tone={overdue > 0 ? 'danger' : 'neutral'} helper={overdue > 0 ? TASKS.tiles.overdueSome : TASKS.tiles.overdueNone} {...(overdue === 0 ? {} : { href: tasksHref('overdue'), linkText: TASKS.tiles.showOverdue })} />
      <Kpi label={TASKS.tiles.thisWeek} value={week} loading={loading} tone={week > 0 ? 'warning' : 'neutral'} unit={TASKS.tiles.ofOpen(total)} helper={TASKS.tiles.thisWeekHelp} {...(week === 0 ? {} : { href: tasksHref('thisWeek'), linkText: TASKS.tiles.showThisWeek })} />
      <Kpi label={TASKS.tiles.later} value={later} loading={loading} unit={TASKS.tiles.ofOpen(total)} helper={TASKS.tiles.laterHelp} {...(later === 0 ? {} : { href: tasksHref('later'), linkText: TASKS.tiles.showLater })} />
    </CardGrid>
  );
}
