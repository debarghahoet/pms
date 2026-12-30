// A person's details while they are read (the drawer, and the person's page before its load ends): the loaded body's
// head and the same rows, by the same terms, with a bar where each value will be, so nothing moves when they arrive. It
// is imported by ../skeleton.tsx, so it is in the eager bundle and stays small.
import { Avatar, SkeletonBar, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { PRODUCT } from '../../../routing/product.ts';
import { PEOPLE } from '../copy.ts';
import styles from './person.module.css';

const BAR_WIDTHS = ['55%', '45%', '35%', '30%', '25%', '30%', '30%', '60%', '35%', '40%', '45%', '50%'] as const;

/** `drawer`: the head and every row; `page`: only the admin's rows the summary row does not hold. */
export function PersonBodySkeleton({ admin, where = 'drawer' }: { admin: boolean; where?: 'drawer' | 'page' }): ReactNode {
  const words = PEOPLE.details;
  const page = where === 'page';
  const terms = [...(page ? [] : [words.department, words.manager, words.reports]), ...(admin ? [...(page ? [] : [words.state, words.role]), words.employeeId, words.companyCode, words.email, words.employment, words.joined, ...(PRODUCT === 'pilot' ? [words.kekaCheck] : []), words.invitation] : [])];
  return (
    <div className={styles.details} aria-busy="true">
      {page ? null : (
        <div className={styles.head}>
          <Avatar name="" />
          <span className={styles.headText}>
            <SkeletonBar width="40%" />
          </span>
        </div>
      )}
      <SummaryList
        items={terms.map((term, index) => {
          const bar = <SkeletonBar width={BAR_WIDTHS[index] ?? '50%'} />;
          // the rows that hold a chip when loaded are a chip high, so is their bar
          return { term, value: term === words.state || term === words.invitation ? <span className={styles.chipHigh}>{bar}</span> : bar };
        })}
      />
    </div>
  );
}
