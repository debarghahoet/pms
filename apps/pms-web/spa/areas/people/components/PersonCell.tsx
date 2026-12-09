import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted, Name, Words } from './text.tsx';
import styles from './text.module.css';

/** A person: an avatar beside their name, and under it, when there is one, a second line; `tag` is a quiet word beside the name ("Admin"). */
export function PersonCell({ name, line, tag }: { name: string; line?: string | null; tag?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <Words>
        <span className={styles.nameLine}>
          <Name>{name}</Name>
          {tag === undefined || tag === null ? null : <Muted>{tag}</Muted>}
        </span>
        {line === undefined || line === null || line === '' ? null : <Muted>{line}</Muted>}
      </Words>
    </span>
  );
}
