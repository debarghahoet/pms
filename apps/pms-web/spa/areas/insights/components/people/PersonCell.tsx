import type { WsInsightsPerson } from '@pms/contracts/api';
import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted } from '../Muted.tsx';
import styles from './people.module.css';
import { roleLine } from './role.ts';

/** A person: an avatar beside a name and a line of role. The name is written beside it, so the avatar is decoration. */
export function PersonCell({ person }: { person: WsInsightsPerson['person'] }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={person.displayName} size="sm" />
      <span className={styles.words}>
        <span className={styles.name}>{person.displayName}</span>
        <Muted>{roleLine(person)}</Muted>
      </span>
    </span>
  );
}
