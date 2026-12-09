// Home's person card, shared by the page and its skeleton so both have the same boxes (11 §11.6 rule 1). It is in
// the eager bundle with the skeleton, which ./area.ts imports.
import type { WsPerson } from '@pms/contracts/api';
import { Avatar, Card, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from './copy.ts';
import styles from './home.module.css';

export interface PersonCardProps {
  /** Null while loading: bars stand where the words will be. */
  person: WsPerson | null;
  /** Who this person is to the reader, above the name: "Your manager". */
  relation: string;
  /** A last row inside the card, such as the reader's role chips. */
  children?: ReactNode;
  as?: 'div' | 'li';
}

export function PersonCard({ person, relation, children, as = 'div' }: PersonCardProps): ReactNode {
  return (
    <Card as={as}>
      <div className={styles.person}>
        <Avatar name={person?.displayName ?? ''} size="lg" />
        <div className={styles.words}>
          <p className={styles.relation}>{relation}</p>
          <p className={styles.name}>{person ? person.displayName : <SkeletonBar width="55%" />}</p>
          <p className={styles.role}>
            {person ? HOME_PAGE.role(person.designation, person.department?.name ?? null) || HOME_PAGE.noRole : <SkeletonBar width="70%" />}
          </p>
        </div>
      </div>
      {children}
    </Card>
  );
}
