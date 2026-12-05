import type { ReactElement } from 'react';
import { cx } from '../cx.ts';
import styles from './Icon.module.css';

// One drawing per shape on a 20 × 20 grid, stroke centre lines inside 2.5–17.5, so a 1.67 px
// stroke keeps 1.67 px clear of the edge (11 §9.2). Shapes are named by what they look like;
// StatusChip maps statuses to them (09 §3.5). fill="none" is set on the <svg>, and only the
// filled parts opt back in, because component CSS may only colour with tokens (11 §12.3).
const FILLED = { fill: 'currentColor', stroke: 'none' } as const;

const SHAPES = {
  /** ○ Not started */
  circle: <circle cx="10" cy="10" r="7.5" />,
  /** ◐ Draft: the left half filled */
  'half-circle': (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 2.5A7.5 7.5 0 0 0 10 17.5Z" {...FILLED} />
    </>
  ),
  /** ● Submitted */
  'filled-circle': <circle cx="10" cy="10" r="7.5" fill="currentColor" />,
  /** ↺ Returned for edit */
  'return-arrow': (
    <>
      <path d="M4.87 13.75A6.5 6.5 0 1 0 4.87 7.25" />
      <path d="M8.25 6.34 4.87 7.25 3.96 3.87" />
    </>
  ),
  /** ✓ in a circle: Approved */
  'check-circle': (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="m6.75 10.25 2.15 2.15 4.35-4.4" />
    </>
  ),
  /** ▲ Released */
  'filled-triangle': <path d="M10 3.25 17.5 16.25H2.5Z" fill="currentColor" />,
  /** ✓ Acknowledged; checkbox and tab ticks */
  check: <path d="m4 10.5 4 4 8-9" />,
  /** – Not acknowledged */
  dash: <path d="M5 10h10" />,
  /** ✕ Missed */
  cross: <path d="m5 5 10 10m0-10L5 15" />,
  /** ⊘ Waived */
  'circle-slash': (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M4.7 15.3 15.3 4.7" />
    </>
  ),
  /** △ Overdue and warnings */
  triangle: <path d="M10 3.25 17.5 16.25H2.5Z" />,
  /** The "Visible to" line */
  eye: (
    <>
      <path d="M2.5 10C4.5 6 7 4.5 10 4.5s5.5 1.5 7.5 5.5c-2 4-4.5 5.5-7.5 5.5S4.5 14 2.5 10Z" />
      <circle cx="10" cy="10" r="2.5" />
    </>
  ),
  /** One drawing, pointing down; `direction` turns it */
  chevron: <path d="m5.5 8 4.5 4.5L14.5 8" />,
  /** InlineMessage */
  info: (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 9.25v4.5" />
      <circle cx="10" cy="6.5" r="1" {...FILLED} />
    </>
  ),
  /** ! in a circle: field errors, the error summary, the paused notice (11 §9.1 #12); info turned over */
  error: (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 6.25v4.5" />
      <circle cx="10" cy="13.5" r="1" {...FILLED} />
    </>
  ),
  /** An open arc: a busy Button's indicator (11 §9.1 #15); Button turns it */
  spinner: <path d="M10 2.5a7.5 7.5 0 1 1-7.5 7.5" />,
} satisfies Record<string, ReactElement>;

export type IconName = keyof typeof SHAPES;
export const ICON_NAMES = Object.keys(SHAPES) as IconName[];

export interface IconProps {
  name: IconName;
  /** sm (16) beside chip and caption text; md (20) beside ui text and larger (CMP-18). */
  size?: 'sm' | 'md';
  /** The chevron only: menus and disclosures point down, back links left, row links right. */
  direction?: 'down' | 'up' | 'left' | 'right';
  className?: string;
}

/** CMP-18. Decorative only: the word beside it carries the meaning (09 §10.4). */
export function Icon({ name, size = 'md', direction, className }: IconProps): ReactElement {
  return (
    <svg
      className={cx(styles.root, className)}
      data-component="icon"
      data-icon={name}
      data-size={size}
      data-direction={name === 'chevron' ? (direction ?? 'down') : undefined}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  );
}
