import type { ReactNode } from 'react';
import styles from './forms.module.css';

/** A form's fields, 12 apart. */
export function FormStack({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.form}>{children}</div>;
}

/** Two short fields side by side where there is room, one above the other below 600 px. */
export function FieldPair({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.pair}>{children}</div>;
}
