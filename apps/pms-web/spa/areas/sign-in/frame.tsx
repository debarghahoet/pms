// The look of the outcome pages (no access, signed out, session ended): a card on the tinted canvas. Shapes and tokens
// only, no images. The sign-in page is not in a frame: it is the overview of the product (./landing/).
import type { ReactNode } from 'react';
import styles from './frame.module.css';

/** The card, centred in the page's content box. */
export function SignInFrame({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className={styles.frame}>
      <div className={styles.card}>{children}</div>
    </div>
  );
}
