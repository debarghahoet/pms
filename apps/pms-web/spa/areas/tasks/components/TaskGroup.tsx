// One urgency group of the list (12 CMP-33): its h2, then a card of its tasks.
import { Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { TASKS } from '../copy.ts';
import { type TaskGroup as TaskGroupData, taskKey } from '../model.ts';
import styles from '../tasks.module.css';
import { TaskRow, type TaskRowProps } from './TaskRow.tsx';

export type TaskGroupProps = Omit<TaskRowProps, 'task'> & { group: TaskGroupData };

export function TaskGroup({ group, ...row }: TaskGroupProps): ReactNode {
  return (
    <div className={styles.group}>
      <h2 className={styles.groupTitle}>{TASKS.groups[group.key]}</h2>
      <Card padding="sm" className="motion-rise">
        <ul className={styles.items}>
          {group.tasks.map((task) => (
            <TaskRow key={taskKey(task)} task={task} {...row} />
          ))}
        </ul>
      </Card>
    </div>
  );
}
