// A person's details while they are read (the drawer, and the person's page before its load ends): the loaded body's
// head and the same rows, by the same terms, with a bar where each value will be, so nothing moves when they arrive. It
// is imported by ../skeleton.tsx, so it is in the eager bundle and stays small.
import { Avatar, SkeletonBar, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './person.module.css';

const BAR_WIDTHS = ['55%', '45%', '35%', '30%', '25%', '60%', '35%', '40%', '50%'] as const;

export function PersonBodySkeleton({ admin, showState = true }: { admin: boolean; showState?: boolean }): ReactNode {
  const words = PEOPLE.details;
  const terms = [words.department, words.manager, words.reports, ...(admin ? [...(showState ? [words.state] : []), words.role, words.email, words.employment, words.joined, words.invitation] : [])];
  return (
    <div className={styles.details} aria-busy="true">
      <div className={styles.head}>
        <Avatar name="" size="lg" />
        <span className={styles.headText}>
          <SkeletonBar width="40%" />
        </span>
      </div>
      <SummaryList items={terms.map((term, index) => ({ term, value: <SkeletonBar width={BAR_WIDTHS[index] ?? '50%'} /> }))} />
    </div>
  );
}
