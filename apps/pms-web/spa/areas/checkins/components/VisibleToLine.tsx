// 09 §3.6's "Visible to" line: the API's people and a check-in's clauses, wrapped, never cut.
import { Icon } from '@pms/ui';
import type { ReactNode } from 'react';
import { VISIBLE_TO } from '../copy.ts';
import styles from './parts.module.css';

export function VisibleToLine({ parts }: { parts: readonly string[] }): ReactNode {
  return (
    <p className={styles.visibleTo} data-component="visible-to-line">
      <Icon name="eye" size="sm" />
      <span>
        {VISIBLE_TO.label} {parts.join(' · ')}
      </span>
    </p>
  );
}
