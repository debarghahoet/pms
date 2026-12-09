import type { WsInsightsPerson } from '@pms/contracts/api';
import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted } from '../Muted.tsx';
import styles from './people.module.css';
import { roleLine } from './role.ts';

/** A person: an avatar beside a name and, unless `compact` (a table row of one line), a line of role. The name is written beside it, so the avatar is decoration. */
export function PersonCell({ person, compact = false }: { person: WsInsightsPerson['person']; compact?: boolean }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={person.displayName} size="sm" />
      <span className={styles.words}>
        <span className={styles.name}>{person.displayName}</span>
        {compact ? null : <Muted>{roleLine(person)}</Muted>}
      </span>
    </span>
  );
}
