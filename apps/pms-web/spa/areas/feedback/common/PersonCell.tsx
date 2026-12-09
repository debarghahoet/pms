// A person and, under them, one muted line: a request's title, a designation. The same boxes everywhere it is used.
import type { WsPerson } from '@pms/contracts/api';
import { Avatar, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './PersonCell.module.css';
import text from './text.module.css';

export interface PersonCellProps {
  person: Pick<WsPerson, 'displayName'>;
  /** The muted line under the name. */
  sub?: string | null | undefined;
  /** For the row that holds it, to place it beside whatever closes the row. */
  className?: string | undefined;
}

export function PersonCell({ person, sub, className }: PersonCellProps): ReactNode {
  return (
    <span className={cx(styles.person, className)}>
      <Avatar name={person.displayName} size="md" />
      <span className={styles.words}>
        <span className={styles.name}>{person.displayName}</span>
        {sub ? <span className={text.muted}>{sub}</span> : null}
      </span>
    </span>
  );
}
