// 09 §3.6's line saying who sees a check-in: the API's people and a check-in's clauses, as sentences, wrapped, never cut.
import { Icon } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './parts.module.css';

export function VisibleToLine({ text }: { text: string }): ReactNode {
  return (
    <p className={styles.visibleTo} data-component="visible-to-line">
      <Icon name="eye" size="sm" />
      <span>{text}</span>
    </p>
  );
}
