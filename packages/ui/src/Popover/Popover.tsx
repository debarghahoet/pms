import { type ReactElement, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import {
  Popover as AriaPopover, type PopoverProps as AriaPopoverProps, OverlayTriggerStateContext,
} from 'react-aria-components';
import { cx } from '../cx.ts';
import styles from './Popover.module.css';

export type PopoverProps = Omit<AriaPopoverProps, 'className' | 'style'> & { className?: string };

// React Aria positions the surface with an inline z-index of 100000; the stacking token wins here.
const STACKING = { zIndex: 'var(--z-popover)' } as const;

// How to close each popover that is open now. --z-popover is above --z-dialog, so a popover left
// open when a dialog opens on its own (the session warning) would sit on top of it.
const OPEN = new Set<() => void>();

/** Closes every open kit popover. SessionDialog (CMP-56) calls it as it opens. */
export function closeOpenPopovers(): void {
  for (const close of [...OPEN]) close();
}

/**
 * CMP-15. The one floating surface under Menu, Select, ComboBox and PersonPicker. It hosts
 * concentric children: menu items and options take `max(var(--radius-2), calc(var(--nest-r) -
 * var(--nest-inset)))`, which is 10 − 4 = 6 here (11 §6.3). Focus containment and return belong
 * to the owning component.
 */
export function Popover({ className, ...props }: PopoverProps): ReactElement {
  // the owner's state (Select, MenuTrigger, DialogTrigger), or the caller's isOpen and onOpenChange
  const trigger = useContext(OverlayTriggerStateContext);
  const controlled = props.isOpen !== undefined;
  const isOpen = controlled ? props.isOpen === true : props.defaultOpen === undefined && trigger?.isOpen === true;
  const close = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    close.current = controlled ? () => props.onOpenChange?.(false) : () => trigger?.close();
  });
  useEffect(() => {
    if (!isOpen) return undefined;
    const fn = (): void => close.current();
    OPEN.add(fn);
    return () => {
      OPEN.delete(fn);
    };
  }, [isOpen]);

  return (
    <AriaPopover
      {...props}
      className={cx(styles.root, className)}
      style={STACKING}
      data-component="popover"
    />
  );
}
