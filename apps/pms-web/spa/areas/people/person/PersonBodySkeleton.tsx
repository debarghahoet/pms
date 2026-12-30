// A person's details while they are read (the drawer, and the person's page before its load ends): the loaded body's
// head and the same rows, by the same terms, with a bar where each value will be, so nothing moves when they arrive. It
// is imported by ../skeleton.tsx, so it is in the eager bundle and stays small.
import { Avatar, SkeletonBar, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './person.module.css';

const BAR_WIDTHS = ['55%', '45%', '35%', '30%', '25%', '30%', '30%', '60%', '35%', '40%', '50%'] as const;

export interface PersonBodySkeletonProps {
  admin: boolean;
  /** `drawer`: the head and every row; `page`: only the admin's rows the summary row does not hold. */
  where?: 'drawer' | 'page';
  /** The person is known not to be able to sign in (their row in the admin table says so), so the loaded details have the Sign-in row. */
  signInRow?: boolean;
  /** The person is known to have a refused sign-in open (the list is read with the People page), so they have the Sign-in problem row. */
  problemRow?: boolean;
  /** The person is known to have an open Keka mismatch (the list is read with the People page), so they have the Keka check row. */
  kekaRow?: boolean;
}

/** The pilot's marker rows come before Invitation, in the loaded details' order (adminItems in PersonBody.tsx). */
export function PersonBodySkeleton({ admin, where = 'drawer', signInRow = false, problemRow = false, kekaRow = false }: PersonBodySkeletonProps): ReactNode {
  const words = PEOPLE.details;
  const page = where === 'page';
  const terms = [...(page ? [] : [words.department, words.manager, words.reports]), ...(admin ? [...(page ? [] : [words.state, words.role]), words.employeeId, words.companyCode, words.email, words.employment, words.joined, words.invitation] : [])];
  // the widths go by the row's place among the rows every person has; a marker row, when there is one, has its own
  const rows: { term: string; width: `${number}%` }[] = terms.map((term, index) => ({ term, width: BAR_WIDTHS[index] ?? '50%' }));
  const markers = [...(signInRow ? [{ term: words.signIn, width: '50%' as const }] : []), ...(problemRow ? [{ term: words.signInProblem, width: '55%' as const }] : []), ...(kekaRow ? [{ term: words.kekaCheck, width: '45%' as const }] : [])];
  if (admin) rows.splice(rows.length - 1, 0, ...markers);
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
        items={rows.map(({ term, width }) => {
          const bar = <SkeletonBar width={width} />;
          // the rows that hold a chip when loaded are a chip high, so is their bar
          return { term, value: term === words.state || term === words.invitation ? <span className={styles.chipHigh}>{bar}</span> : bar };
        })}
      />
    </div>
  );
}
