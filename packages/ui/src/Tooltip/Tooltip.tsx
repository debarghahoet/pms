import type { DOMAttributes, ReactElement, ReactNode } from 'react';
import { type FocusableElement, Focusable, Tooltip as AriaTooltip, TooltipTrigger } from 'react-aria-components';
import { cx } from '../cx.ts';
import { STACKING } from '../stacking.ts';
import styles from './Tooltip.module.css';

/**
 * The gap between a tooltip and what it describes: 8 (--space-2) above or below it. Beside it, 16 (--space-4): beside is the
 * sidebar pill's icons, which sit 8 inside the pill's edge, so the tooltip clears the pill by the same 8.
 */
export const TOOLTIP_OFFSET = { vertical: 8, beside: 16 } as const;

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
  /** Where it opens, away from the edge when there is no room. top by default. `start` and `end` sit beside the trigger, centred on it, as the sidebar rail's squares need. */
  placement?: 'top' | 'bottom' | 'start' | 'end';
  /** How long a pointer rests before it opens, in ms. 500 by default; focus opens it at once. */
  delay?: number;
  /**
   * Draws no tooltip while true, and keeps the trigger where it is in the tree. The sidebar's items use it when their words
   * are showing, so an item that gains or loses its tooltip is never remounted (a focused one would lose its focus).
   */
  disabled?: boolean;
  /** Controlled open state, for a tooltip that must also open on a press (InfoTip: a touch screen has no hover). Leave both out for the usual hover and focus. */
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  className?: string;
}

/**
 * A short hint on hover and focus (never the only way to learn something: an icon button still has its
 * own accessible name, and the full text stays in the page). It describes the trigger, opens above it,
 * and fades by opacity with a few pixels of travel. Escape closes it; it takes no focus and no room.
 */
export function Tooltip({ content, children, focusable = false, placement = 'top', delay = 500, disabled = false, isOpen, onOpenChange, className }: TooltipProps): ReactElement {
  return (
    <TooltipTrigger delay={delay} closeDelay={0} isDisabled={disabled} {...(isOpen !== undefined ? { isOpen } : {})} {...(onOpenChange ? { onOpenChange } : {})}>
      {focusable ? <Focusable>{children as ReactElement<DOMAttributes<FocusableElement>, string>}</Focusable> : children}
      <AriaTooltip placement={placement} offset={placement === 'start' || placement === 'end' ? TOOLTIP_OFFSET.beside : TOOLTIP_OFFSET.vertical} className={cx(styles.root, className)} style={STACKING} data-component="tooltip" data-motion="arrive">
        {content}
      </AriaTooltip>
    </TooltipTrigger>
  );
}
