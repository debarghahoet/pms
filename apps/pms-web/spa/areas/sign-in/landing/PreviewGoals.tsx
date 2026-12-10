import { Avatar, Icon, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { PREVIEW } from './copy.ts';
import styles from './preview.module.css';

type Row = (typeof PREVIEW.goals.rows)[number];

/** True when a later row sits at the same depth under the same parent: its elbow's line carries on down. */
function hasNext(rows: readonly Row[], index: number): boolean {
  const depth = rows[index]?.depth ?? 0;
  for (const row of rows.slice(index + 1)) {
    if (row.depth < depth) return false;
    if (row.depth === depth) return true;
  }
  return false;
}

/** Company, department, person: each level sits one step in from the one above it, joined by an elbow. */
export function PreviewGoals(): ReactNode {
  const { title, rows } = PREVIEW.goals;
  return (
    <div className={cx(styles.card, styles.goalsCard)}>
      <p className={styles.cardTitle}>{title}</p>
      <ul className={styles.goals} role="list">
        {rows.map((row, index) => (
          <li key={row.title} className={styles.goal} data-depth={row.depth} data-more={hasNext(rows, index) ? 'true' : undefined}>
            <span className={styles.lead}>
              {row.kind === 'person' ? <Avatar name={row.meta} size="sm" /> : <Icon name={row.kind === 'company' ? 'building' : 'users'} size="sm" />}
            </span>
            <span className={styles.goalText}>
              <span className={styles.goalTitle}>{row.title}</span>
              <span className={styles.goalMeta}>{row.meta}</span>
            </span>
            <span className={styles.percent}>
              <svg className={styles.bar} height="4" aria-hidden="true" focusable="false">
                <rect className={styles.track} width="100%" height="4" rx="2" />
                <rect className={styles.fill} width={`${row.percent}%`} height="4" rx="2" />
              </svg>
              {row.percent}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
