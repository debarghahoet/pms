import { type ReactElement, type ReactNode, useRef } from 'react';
import { Button, DialogTrigger } from 'react-aria-components';
import { BellGlyph, BellPanel } from '../AppShell/BellPanel.tsx';
import { useShell } from '../AppShell/shell.ts';
import { cx } from '../cx.ts';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './RoleNav.module.css';

export interface NavBellItemProps {
  /** The item's label, drawn where the words show: "Notifications". In the closed pill it is the tooltip. */
  label: string;
  /** The button's accessible name, which carries the count ("Notifications, 3 unread") and so contains the label (WCAG 2.5.3). */
  name: string;
  /** Something is unread: the dot is drawn over the icon. False for none and while the count is not known. */
  unread: boolean;
  /** The panel's name. */
  panelLabel: string;
  /** The item holds the current page (the Notifications page is open). */
  current?: 'page' | 'true' | undefined;
  /** The panel's content (ui-standards 3.8a); `close` closes it. */
  children: (close: () => void) => ReactNode;
}

/**
 * The sidebar's Notifications item from 1024 px (ui-standards 3.9): the same row as a navigation link (an icon and a label in the open sidebar,
 * a 40 round button with a tooltip in the pill), but a button: a press opens the notifications popover out to the item's end side, its top edge
 * level with the item (BellPanel). The unread dot is over the icon. It never navigates; the page is the popover's "See all".
 */
export function NavBellItem({ label, name, unread, panelLabel, current, children }: NavBellItemProps): ReactElement {
  const shell = useShell();
  const rail = shell.collapsed;
  const button = useRef<HTMLButtonElement>(null);
  return (
    <DialogTrigger
      onOpenChange={(open) => {
        // a press does not focus a button in every browser (Safari's): focus is on the item as the panel opens, so it is the item focus returns to
        if (open) button.current?.focus({ preventScroll: true });
      }}
    >
      <Tooltip content={label} placement="end" disabled={!rail}>
        <Button
          ref={button}
          className={cx(styles.link)}
          data-collapsed={rail ? 'true' : 'false'}
          data-component="nav-bell"
          aria-label={name}
          aria-haspopup="dialog"
          {...(current ? { 'aria-current': current } : {})}
        >
          <BellGlyph unread={unread} />
          {rail ? null : <span className={styles.label}>{label}</span>}
        </Button>
      </Tooltip>
      <BellPanel placement="sidebar" label={panelLabel} bell={button}>
        {children}
      </BellPanel>
    </DialogTrigger>
  );
}
