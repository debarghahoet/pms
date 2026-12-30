// A person's details while they are read (the drawer, and the person's page before its load ends): the loaded body's
// head and the same rows, by the same terms, with a bar where each value will be, so nothing moves when they arrive. It
// is imported by ../skeleton.tsx, so it is in the eager bundle and stays small.
import { Avatar, SkeletonBar, type SummaryItem, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './person.module.css';

const BAR_WIDTHS = ['55%', '45%', '35%', '30%', '25%', '30%', '30%', '60%', '35%', '40%', '50%'] as const;

export interface PersonBodySkeletonProps {
  admin: boolean;
  /** `drawer`: the head and every row; `page`: only the admin's rows the summary row does not hold. */
  where?: 'drawer' | 'page';
  /** The person is known not to be able to sign in (their row or the list read with the People page says so). */
  signInRow?: boolean;
  /** Their refused sign-ins and open Keka mismatches, in words, from the lists read with the People page. */
  problems?: readonly string[];
  kekaCheck?: readonly string[];
}

/**
 * The pilot's rows only some people have. Their words are known before the person is read, and they wrap over several
 * lines, so the skeleton draws the words themselves: a bar one line high would move every row below it.
 */
export function markerItems(signInRow: boolean, problems: readonly string[], kekaCheck: readonly string[]): { term: string; value: string }[] {
  const words = PEOPLE.details;
  return [
    ...(signInRow ? [{ term: words.signIn, value: words.cannotSignIn }] : []),
    ...(problems.length > 0 ? [{ term: words.signInProblem, value: problems.join(' ') }] : []),
    ...(kekaCheck.length > 0 ? [{ term: words.kekaCheck, value: kekaCheck.join(' ') }] : []),
  ];
}

/** The pilot's marker rows come before Invitation, in the loaded details' order (adminItems in PersonBody.tsx). */
export function PersonBodySkeleton({ admin, where = 'drawer', signInRow = false, problems = [], kekaCheck = [] }: PersonBodySkeletonProps): ReactNode {
  const words = PEOPLE.details;
  const page = where === 'page';
  const terms = [...(page ? [] : [words.department, words.manager, words.reports]), ...(admin ? [...(page ? [] : [words.state, words.role]), words.employeeId, words.companyCode, words.email, words.employment, words.joined, words.invitation] : [])];
  // the widths go by the row's place among the rows every person has
  const rows: SummaryItem[] = terms.map((term, index) => {
    const bar = <SkeletonBar width={BAR_WIDTHS[index] ?? '50%'} />;
    // the rows that hold a chip when loaded are a chip high, so is their bar
    return { term, value: term === words.state || term === words.invitation ? <span className={styles.chipHigh}>{bar}</span> : bar };
  });
  if (admin) rows.splice(rows.length - 1, 0, ...markerItems(signInRow, problems, kekaCheck));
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
      <SummaryList items={rows} />
    </div>
  );
}
