// The cells of a goals table, each one line: a person, a goal's title, and a goal's progress.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { Avatar, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { GOALS } from '../copy.ts';
import { BAR_TONE } from './chips.tsx';
import { Name } from './text.tsx';
import styles from './parts.module.css';

export function PersonCell({ name }: { name: string }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <Name>{name}</Name>
    </span>
  );
}

/** What kind of goal it is: shown in the goal's drawer, not in the table, whose cells are one line. */
export function kindOf(goal: Pick<WsOkrObjectiveSummary, 'level' | 'orgUnit'>): string {
  if (goal.level === 'company') return GOALS.subline.company;
  if (goal.level === 'department') return GOALS.subline.department(goal.orgUnit?.name ?? null);
  return GOALS.subline.individual(null);
}

/** A goal's first cell: its title on one line. What kind of goal it is, and the note it was returned with, are in its drawer. */
export function GoalCell({ goal }: { goal: WsOkrObjectiveSummary }): ReactNode {
  return <Name>{goal.title}</Name>;
}

export function ProgressCell({ goal }: { goal: WsOkrObjectiveSummary }): ReactNode {
  return (
    <span className={styles.meter}>
      <ProgressBar label={GOALS.progressLabel(goal.title)} value={goal.progress} hideLabel size="md" tone={BAR_TONE[goal.status]} />
    </span>
  );
}
