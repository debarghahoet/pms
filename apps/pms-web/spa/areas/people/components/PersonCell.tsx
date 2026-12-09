import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted, Name, Words } from './text.tsx';
import styles from './text.module.css';

/** A person: an avatar beside their name, and under it, when there is one, a second line. */
export function PersonCell({ name, line }: { name: string; line?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <Words>
        <Name>{name}</Name>
        {line === undefined || line === null || line === '' ? null : <Muted>{line}</Muted>}
      </Words>
    </span>
  );
}
