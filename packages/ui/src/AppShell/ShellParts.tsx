import { type ReactElement, type ReactNode, useLayoutEffect, useRef } from 'react';
import { Link } from 'react-aria-components';
import { cx } from '../cx.ts';
import styles from './AppShell.module.css';

/** The brand's second word, beside the "PMS" mark; hidden in the rail. */
const BRAND_NAME = 'Performance';

/** The brand: the "PMS" mark and, with room, the product's word. The link's name is "PMS" alone; the word is decoration. */
export function Brand({ homeHref, onPress }: { homeHref: string; onPress?: (() => void) | undefined }): ReactElement {
  return (
    <Link href={homeHref} className={cx(styles.brand)} {...(onPress ? { onPress } : {})}>
      <span className={styles.mark}>PMS</span>
      <span className={styles.brandName} aria-hidden="true">
        {BRAND_NAME}
      </span>
    </Link>
  );
}

/** Stand-ins for the sidebar's rows while the session loads: the same rows in the same places the real ones take. */
export function PendingRows(): ReactElement {
  return (
    <div className={styles.pendingRows} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
        <span key={row} className={styles.pendingRow} />
      ))}
    </div>
  );
}

/** The navigation's scroll area: when the window is too short for every item, the current item is brought into view as the page changes. */
export function NavScroll({ watch, children }: { watch: unknown; children: ReactNode }): ReactElement {
  const area = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    area.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [watch]);
  return (
    <div ref={area} className={styles.scroll}>
      {children}
    </div>
  );
}
