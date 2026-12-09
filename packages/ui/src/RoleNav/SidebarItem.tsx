import type { ReactElement } from 'react';
import { Button } from 'react-aria-components';
import { useShell } from '../AppShell/shell.ts';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './RoleNav.module.css';

export interface SidebarItemProps {
  /** What it does, in words: "Take the tour". In the collapsed rail it is the tooltip and the button's `aria-label`, the button being its icon alone. */
  label: string;
  icon: IconName;
  onPress?: () => void;
  /** Set on a button that opens or closes something, such as the sidebar's own collapse control. */
  'aria-expanded'?: boolean;
  /** A guided tour's landmark. */
  'data-tour'?: string;
}

/**
 * A button that looks like a navigation item, for the sidebar's footer: the same row, icon and label as RoleNav's
 * links, and in the collapsed rail the same compact square and tooltip. It acts; it never navigates.
 */
export function SidebarItem({ label, icon, onPress, ...rest }: SidebarItemProps): ReactElement {
  const shell = useShell();
  // always inside its tooltip, which is off while the words show: opening the rail over the page remounts nothing
  return (
    <Tooltip content={label} placement="end" disabled={!shell.collapsed}>
      <Button
        className={cx(styles.link)}
        {...(onPress ? { onPress } : {})}
        data-collapsed={shell.collapsed ? 'true' : 'false'}
        data-compact={shell.collapsed || shell.overlay ? 'true' : 'false'}
        {...(shell.collapsed ? { 'aria-label': label } : {})}
        {...rest}
      >
        <Icon name={icon} />
        {shell.collapsed ? null : (
          <span className={styles.label} {...(shell.overlay ? { 'data-motion': 'fade' } : {})}>
            {label}
          </span>
        )}
      </Button>
    </Tooltip>
  );
}
