// My tasks while its list loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms
// (11 §11.4 rule 4). It is imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for
// (rule 6). The header is the page's own; the list region has the page's boxes, its five rows' text as bars, and is
// busy (11 §11.6 rules 1 to 4). The router has already waited the 300 ms, so the bars show at once.
import { PageHeader, SKELETON_ROWS, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { TASKS } from './copy.ts';
import styles from './tasks.module.css';

/** Each row's two runs, varied so the rows don't look identical. */
const WIDTHS = [
  ['45%', '60%'],
  ['38%', '52%'],
  ['50%', '64%'],
  ['42%', '48%'],
  ['35%', '56%'],
] as const;

export function TasksPending(): ReactNode {
  return (
    <div className={styles.page}>
      <PageHeader title={TASKS.title} />
      <div className={styles.list} aria-busy="true" data-skeleton="shown">
        <div className={styles.group} aria-hidden="true">
          <div className={styles.groupTitle}>
            <SkeletonBar width="20%" />
          </div>
          <ul className={styles.items}>
            {WIDTHS.slice(0, SKELETON_ROWS).map(([title, meta]) => (
              <li key={`${title}${meta}`} className={styles.task}>
                <div className={styles.title}>
                  <SkeletonBar width={title} />
                </div>
                <p className={styles.meta}>
                  <SkeletonBar width={meta} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
