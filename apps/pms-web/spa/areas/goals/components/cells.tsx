// The cells of a goals table: a person, a goal with its quiet second line, and a goal's progress.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { Avatar, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { GOALS } from '../copy.ts';
import { BAR_TONE } from './chips.tsx';
import { Name, Words, Muted } from './text.tsx';
import styles from './parts.module.css';

export function PersonCell({ name }: { name: string }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <Name>{name}</Name>
    </span>
  );
}

/** What kind of goal it is, or the note it was returned with. */
function subline(goal: WsOkrObjectiveSummary): string {
  if (goal.state === 'draft' && goal.approvalState === 'returned' && goal.decisionNote !== null) return GOALS.subline.returned(goal.decisionNote);
  if (goal.level === 'company') return GOALS.subline.company;
  if (goal.level === 'department') return GOALS.subline.department(goal.orgUnit?.name ?? null);
  return GOALS.subline.individual(null);
}

/** A goal's first cell: its title, and under it what kind of goal it is. */
export function GoalCell({ goal }: { goal: WsOkrObjectiveSummary }): ReactNode {
  return (
    <Words>
      <Name>{goal.title}</Name>
      <Muted>{subline(goal)}</Muted>
    </Words>
  );
}

export function ProgressCell({ goal }: { goal: WsOkrObjectiveSummary }): ReactNode {
  return (
    <span className={styles.meter}>
      <ProgressBar label={GOALS.progressLabel(goal.title)} value={goal.progress} hideLabel size="md" tone={BAR_TONE[goal.status]} />
    </span>
  );
}
