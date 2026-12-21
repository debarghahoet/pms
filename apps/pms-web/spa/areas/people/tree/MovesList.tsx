// Who moves where in a confirmation: at most seven lines, then how many more.
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './orgTree.module.css';

const MOST_LISTED = 7;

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
