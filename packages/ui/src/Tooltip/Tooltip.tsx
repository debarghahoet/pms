import type { DOMAttributes, ReactElement, ReactNode } from 'react';
import { type FocusableElement, Focusable, Tooltip as AriaTooltip, TooltipTrigger } from 'react-aria-components';
import { cx } from '../cx.ts';
import styles from './Tooltip.module.css';

// React Aria positions the surface with an inline z-index of 100000; the stacking token wins here, as it does for Popover.
const STACKING = { zIndex: 'var(--z-popover)' } as const;

export interface TooltipProps {
  /** The words: a name for an icon button, or the whole of a truncated text. Short, plain text. */
  content: ReactNode;
  /**
   * What the tooltip describes. A kit Button or Link (or any React Aria component that takes focus) works as it is.
   * For a plain element such as a clipped text run, pass `focusable` so a keyboard can reach it too.
   */
  children: ReactElement;
  /** Makes a plain element a stop in the tab order, so keyboard users get the tooltip as well. Off for a Button or Link. */
  focusable?: boolean;
  /** Where it opens, away from the edge when there is no room. top by default. */
  placement?: 'top' | 'bottom' | 'start' | 'end';
  /** How long a pointer rests before it opens, in ms. 500 by default; focus opens it at once. */
  delay?: number;
  className?: string;
}

/**
 * A short hint on hover and focus (never the only way to learn something: an icon button still has its
 * own accessible name, and the full text stays in the page). It describes the trigger, opens above it,
 * and fades by opacity with a few pixels of travel. Escape closes it; it takes no focus and no room.
 */
export function Tooltip({ content, children, focusable = false, placement = 'top', delay = 500, className }: TooltipProps): ReactElement {
  return (
    <TooltipTrigger delay={delay} closeDelay={0}>
      {focusable ? <Focusable>{children as ReactElement<DOMAttributes<FocusableElement>, string>}</Focusable> : children}
      <AriaTooltip placement={placement} offset={8} className={cx(styles.root, className)} style={STACKING} data-component="tooltip">
        {content}
      </AriaTooltip>
    </TooltipTrigger>
  );
}
