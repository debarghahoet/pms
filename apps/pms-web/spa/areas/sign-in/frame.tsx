// The look of the public pages (SCR-01 and its outcome pages): a card on the tinted canvas and, on the sign-in page from
// 1024 px, a calm brand panel beside it. Shapes and tokens only, no images, and the panel is decoration: it is hidden from
// assistive technology and holds nothing to press, so the page's one h1, its words and its controls are the card's.
import { cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { BRAND_PANEL } from './copy.ts';
import styles from './frame.module.css';

export interface SignInFrameProps {
  /** The brand panel beside the card, from 1024 px. The sign-in page has it; the outcome pages are the card alone. */
  brand?: boolean;
  children: ReactNode;
}

/** The card, centred in the page's content box, with the brand panel beside it when asked. */
export function SignInFrame({ brand = false, children }: SignInFrameProps): ReactNode {
  return (
    <div className={cx(styles.frame)} data-brand={brand ? 'true' : undefined}>
      {brand ? (
        <div className={styles.panel} aria-hidden="true">
          <span className={cx(styles.shape, styles.shapeLarge)} />
          <span className={cx(styles.shape, styles.shapeMedium)} />
          <span className={cx(styles.shape, styles.shapeSmall)} />
          <p className={styles.tagline}>{BRAND_PANEL.tagline}</p>
          <ul className={styles.points} role="list">
            {BRAND_PANEL.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={styles.cardColumn}>
        <div className={styles.card}>{children}</div>
      </div>
    </div>
  );
}
