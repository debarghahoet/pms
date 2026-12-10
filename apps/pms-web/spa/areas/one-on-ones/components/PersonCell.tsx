import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './components.module.css';

/** A person as a table row names them, on one line: an avatar, their name and, if there is one, a short muted tag (such as "You") after it. */
export function PersonCell({ name, tag }: { name: string; tag?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="md" />
      <span className={styles.name}>{name}</span>
      {tag ? <span className={styles.muted}>{tag}</span> : null}
    </span>
  );
}
