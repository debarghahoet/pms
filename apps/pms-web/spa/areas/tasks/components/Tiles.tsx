// My tasks' figures, shared by the page and its skeleton so both have the same boxes: how many tasks are overdue, due this
// week and later. Eager (the skeleton imports it), so it stays small. The tiles only read; the filter above them chooses.
import type { Task } from '@pms/contracts/api';
import { KpiStrip } from '@pms/ui';
import type { ReactNode } from 'react';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { TASKS } from '../copy.ts';
import { groupOf } from '../model.ts';

/** The three figures above the list. `tasks` is null while it loads, and the tiles keep their boxes; `failed`, the list could not be read: dashes, in the same boxes. */
export function Tiles({ tasks, today, failed = false }: { tasks: readonly Task[] | null; today: string; failed?: boolean }): ReactNode {
  const loading = tasks === null && !failed;
  const count = (key: 'overdue' | 'thisWeek' | 'later'): number => (tasks ?? []).filter((task) => groupOf(task, today) === key).length;
  const overdue = count('overdue');
  const week = count('thisWeek');
  const later = count('later');
  // "of 0" says nothing: with no tasks the figures stand alone
  const unit = failed || (tasks?.length ?? 0) === 0 ? {} : { unit: TASKS.tiles.ofOpen(tasks?.length ?? 0) };
  return (
    <KpiStrip aria-label={TASKS.tiles.label}>
      <Kpi label={TASKS.tiles.overdue} value={failed ? null : overdue} {...unit} loading={loading} tone={countTone('overdue', overdue)} helper={failed ? '' : overdue > 0 ? TASKS.tiles.overdueSome : TASKS.tiles.overdueNone} />
      <Kpi label={TASKS.tiles.thisWeek} value={failed ? null : week} {...unit} loading={loading} tone={countTone('entry_due', week)} helper={failed ? '' : TASKS.tiles.thisWeekHelp} />
      <Kpi label={TASKS.tiles.later} value={failed ? null : later} {...unit} loading={loading} helper={failed ? '' : TASKS.tiles.laterHelp} />
    </KpiStrip>
  );
}
