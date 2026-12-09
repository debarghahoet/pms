// One reviewer in a list: a person and a line under their name, then whatever closes the row (a chip, a button). A row
// is a control high, so a chip arriving moves nothing. Used by the request's drawer and by the new-request form.
import type { ReactNode } from 'react';
import { PersonCell } from './PersonCell.tsx';
import styles from './ReviewerRow.module.css';

export interface ReviewerRowProps {
  name: string;
  /** The line under the name: their relationship, and why they declined. */
  sub?: string | undefined;
  /** At the end of the row. */
  children?: ReactNode;
}

export function ReviewerRow({ name, sub, children }: ReviewerRowProps): ReactNode {
  return (
    <li className={styles.row}>
      <PersonCell person={{ displayName: name }} sub={sub} className={styles.who} />
      {children}
    </li>
  );
}

/** The list the rows go in. */
export function ReviewerList({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <ul className={styles.list} role="list" aria-label={label}>
      {children}
    </ul>
  );
}
