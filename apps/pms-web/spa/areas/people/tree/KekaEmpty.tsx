// The Keka cards' empty states: the kit's placeholder of what will appear with one line over it (ui-standards 4, Empty card).
import { EmptyBody, type PlaceholderSpec } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './orgTree.module.css';

/** `fill`: it is all the card's body holds. */
export function KekaEmpty({ message, fill = false, ...spec }: PlaceholderSpec & { message: string; fill?: boolean }): ReactNode {
  return (
    <div className={fill ? styles.kekaFill : styles.kekaGhost}>
      <EmptyBody {...spec} message={message} />
    </div>
  );
}
