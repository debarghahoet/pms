import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './person.module.css';

/** A person as a table row names them, on one line: an avatar beside their name. Their designation and manager are in the review. */
export function PersonCell({ name }: { name: string }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <span className={styles.name}>{name}</span>
    </span>
  );
}
