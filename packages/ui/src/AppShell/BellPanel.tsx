import { type ReactElement, type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react';
import { Dialog } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Popover } from '../Popover/Popover.tsx';
import styles from './BellPanel.module.css';

/**
 * The bell's glyph with its unread dot (ui-standards 3.9): the 20 bell, and over its top corner a solid dot a third of its size, out of flow, with a
 * ring in the surface colour. It is drawn only when something is unread; coming or going it moves and resizes nothing. Hidden from assistive
 * technology: the count is in the control's name.
 */
export function BellGlyph({ unread }: { unread: boolean }): ReactElement {
  return (
    <span className={styles.glyph}>
      <Icon name="bell" />
      {unread ? <span className={styles.dot} aria-hidden="true" data-component="bell-dot" /> : null}
    </span>
  );
}

export interface BellPanelProps {
  /** Where the bell is: the sidebar's item (the panel opens to its end side, its top edge level with the item) or the phone's top bar (down from the bar). */
  placement: 'sidebar' | 'bar';
  /** The panel's name (a dialog). */
  label: string;
  /** The bell: where the panel grows from. */
  bell: RefObject<HTMLElement | null>;
  /** The bar the panel hangs from (placement `bar`): it is as wide as the bar and its start is the bar's. */
  bar?: RefObject<HTMLElement | null>;
  /** The panel's content; `close` closes the panel (a row that opens something calls it). */
  children: (close: () => void) => ReactNode;
}

/** The sidebar item's gap to its panel: the flyout's, 12 (RoleNav's Admin menu). */
const SIDEBAR_OFFSET = 12;
/** The bar's gap to its panel: 4 (`--space-1`). */
const BAR_OFFSET = 4;

/**
 * The popover a bell opens (ui-standards 3.8a): the kit's Popover holding a Dialog, so React Aria moves focus in, closes on Esc and on a press
 * outside, and returns focus to the bell. It opens out of the bell and grows from its corner (the stylesheet's motion; the origin below is the
 * bell's centre along the bar for the phone's panel, whose width is the bar's). Its content is the owner's.
 */
export function BellPanel({ placement, label, bell, bar, children }: BellPanelProps): ReactElement {
  const onBar = placement === 'bar';
  return (
    <Popover
      placement={onBar ? 'bottom start' : 'end top'}
      offset={onBar ? BAR_OFFSET : SIDEBAR_OFFSET}
      // under the bar it is the bar's own width, edge to edge: React Aria's 12 of room at the window's edges would push it off the screen
      {...(onBar && bar ? { triggerRef: bar, containerPadding: 0 } : {})}
      className={cx(styles.popover, onBar ? styles.onBar : styles.onSidebar)}
    >
      <Dialog aria-label={label} className={cx(styles.panel)} data-component="bell-panel" data-placement={placement}>
        {({ close }) => (
          <Origin bell={bell} onBar={onBar}>
            {children(close)}
          </Origin>
        )}
      </Dialog>
    </Popover>
  );
}

/**
 * Sets the popover's transform origin to the bell, so it grows out of it: beside the sidebar it is the start edge's top (the stylesheet's
 * default); under the bar it is the bell's centre on the panel's top edge. Measured as the panel mounts and again on the next two frames, when React
 * Aria has placed it.
 */
function Origin({ bell, onBar, children }: { bell: RefObject<HTMLElement | null>; onBar: boolean; children: ReactNode }): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!onBar) return undefined;
    let frame = 0;
    let left = 2;
    const set = (): void => {
      const popover = root.current?.closest<HTMLElement>('[data-component="popover"]');
      const button = bell.current;
      if (!popover || !button) return;
      const at = popover.getBoundingClientRect();
      const from = button.getBoundingClientRect();
      popover.style.transformOrigin = `${Math.round(from.left + from.width / 2 - at.left)}px 0px`;
      if (left-- > 0) frame = requestAnimationFrame(set);
    };
    set();
    return () => cancelAnimationFrame(frame);
  }, [bell, onBar]);
  return (
    <div ref={root} className={styles.body}>
      {children}
    </div>
  );
}
