import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './components.module.css';

/** A person as a list names them: an avatar beside their name and a muted line. */
export function PersonCell({ name, detail }: { name: string; detail?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="md" />
      <span className={styles.words}>
        <span className={styles.name}>{name}</span>
        {detail ? <span className={styles.muted}>{detail}</span> : null}
      </span>
    </span>
  );
}
