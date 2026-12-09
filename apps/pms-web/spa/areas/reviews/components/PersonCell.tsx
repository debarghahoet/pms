import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted } from './layout.tsx';
import styles from './person.module.css';

/** A person: an avatar beside their name and a muted line. */
export function PersonCell({ name, line }: { name: string; line?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <span className={styles.words}>
        <span className={styles.name}>{name}</span>
        {line ? <Muted>{line}</Muted> : null}
      </span>
    </span>
  );
}
