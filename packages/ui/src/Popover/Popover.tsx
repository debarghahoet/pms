import type { ReactElement } from 'react';
import { Popover as AriaPopover, type PopoverProps as AriaPopoverProps } from 'react-aria-components';
import { cx } from '../cx.ts';
import styles from './Popover.module.css';

export type PopoverProps = Omit<AriaPopoverProps, 'className' | 'style'> & { className?: string };

// React Aria positions the surface with an inline z-index of 100000; the stacking token wins here.
const STACKING = { zIndex: 'var(--z-popover)' } as const;

/**
 * CMP-15. The one floating surface under Menu, Select, ComboBox and PersonPicker. It hosts
 * concentric children: menu items and options take `max(var(--radius-2), calc(var(--nest-r) -
 * var(--nest-inset)))`, which is 10 − 4 = 6 here (11 §6.3). Focus containment and return belong
 * to the owning component.
 */
export function Popover({ className, ...props }: PopoverProps): ReactElement {
  return (
    <AriaPopover
      {...props}
      className={cx(styles.root, className)}
      style={STACKING}
      data-component="popover"
    />
  );
}
