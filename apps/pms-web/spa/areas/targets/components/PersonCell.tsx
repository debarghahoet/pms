import { Avatar } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './components.module.css';
import { Muted, Name, Words } from './text.tsx';

export interface PersonCellProps {
  name: string;
  designation: string | null;
  /** The avatar's size: `sm` in the team table's rows, `md` at the head of a target's drawer. */
  size?: 'sm' | 'md';
}

/** A person: an avatar beside their name and designation. The avatar is decorative, because the name is written beside it. */
export function PersonCell({ name, designation, size = 'sm' }: PersonCellProps): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size={size} />
      <Words>
        <Name>{name}</Name>
        {designation === null ? null : <Muted>{designation}</Muted>}
      </Words>
    </span>
  );
}
