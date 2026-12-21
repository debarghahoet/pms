// Who moves where in a confirmation: at most seven lines, then how many more. While the server's plan loads, the same list as bars, one per
// line the plan is expected to hold, so the plan lands in the same boxes (no layout shift).
import { SkeletonBar, useSkeleton } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './orgTree.module.css';

const MOST_LISTED = 7;
const WIDTHS = ['56%', '48%', '62%', '44%', '58%', '50%', '40%', '30%'] as const;

/** The lines a list of `count` moves takes: at most seven, then one for how many more. */
const rowsFor = (count: number): number => Math.min(count, MOST_LISTED) + (count > MOST_LISTED ? 1 : 0);

export function Moves({ lines }: { lines: readonly string[] }): ReactNode {
  if (lines.length === 0) return null;
  const rest = lines.length - MOST_LISTED;
  return (
    <ul className={styles.moves} aria-label={PEOPLE.tree.moveListLabel}>
      {lines.slice(0, MOST_LISTED).map((line) => (
        <li key={line} className={styles.move}>
          {line}
        </li>
      ))}
      {rest > 0 ? <li className={styles.move}>{PEOPLE.tree.moreMoves(rest)}</li> : null}
    </ul>
  );
}

/** `Moves` while the plan loads: `count` is the tree's own estimate by the server's rule. */
export function MovesSkeleton({ count }: { count: number }): ReactNode {
  const region = useSkeleton(true);
  if (count === 0) return null;
  return (
    <ul className={styles.moves} aria-label={PEOPLE.tree.moveListLabel} {...region}>
      {WIDTHS.slice(0, rowsFor(count)).map((width) => (
        <li key={width} className={styles.move}>
          <SkeletonBar width={width} />
        </li>
      ))}
    </ul>
  );
}
