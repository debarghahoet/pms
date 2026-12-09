import { type ReactElement, type ReactNode, useLayoutEffect, useRef } from 'react';
import { Button as AriaButton, Link } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './AppShell.module.css';
import { SIDEBAR_TOGGLE, useShell } from './shell.ts';

/** The brand's second word, beside the "PMS" mark; not drawn in the rail. */
const BRAND_NAME = 'Performance';

/**
 * The brand: the "PMS" mark and, with room, the product's word. The link's name is "PMS" alone; the word is decoration.
 * In the collapsed rail it is the mark alone, in a square, with the name as its tooltip.
 */
export function Brand({ homeHref, onPress }: { homeHref: string; onPress?: (() => void) | undefined }): ReactElement {
  const shell = useShell();
  const rail = shell.collapsed;
  // always inside its tooltip (switched off while the words show), so opening the rail over the page remounts nothing
  return (
    <Tooltip content="PMS" placement="end" disabled={!rail}>
      <Link href={homeHref} className={cx(styles.brand)} data-collapsed={rail ? 'true' : 'false'} {...(onPress ? { onPress } : {})}>
        <span className={styles.mark}>PMS</span>
        {rail ? null : (
          <span className={styles.brandName} aria-hidden="true" {...(shell.overlay ? { 'data-motion': 'fade' } : {})}>
            {BRAND_NAME}
          </span>
        )}
      </Link>
    </Tooltip>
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
      <ScrollArea aria-label="Main menu">{children}</ScrollArea>
    </div>
  );
}

/**
 * The pin button, a compact icon button beside the product mark: "Unpin menu" while the sidebar is pinned open, "Pin menu" while it is
 * the icon rail. Its name is its `aria-label` and its tooltip. In the rail (and while the rail is open over the page) there is no room
 * beside the mark, so it sits under it in a 44 square like every item there, in the same place in both, so nothing moves as the rail
 * opens. It is one element in every state, so keyboard focus survives the rail opening.
 */
export function PinButton({ pinned, onPress }: { pinned: boolean; onPress: () => void }): ReactElement {
  const shell = useShell();
  const rail = shell.collapsed || shell.overlay;
  const label = pinned ? SIDEBAR_TOGGLE.collapse : SIDEBAR_TOGGLE.expand;
  return (
    <Tooltip content={label} placement={rail ? 'end' : 'bottom'}>
      <AriaButton className={cx(styles.iconButton, styles.pin)} aria-label={label} aria-expanded={pinned} data-compact={rail ? 'true' : 'false'} onPress={onPress}>
        <Icon name={pinned ? 'collapse' : 'expand'} />
      </AriaButton>
    </Tooltip>
  );
}
