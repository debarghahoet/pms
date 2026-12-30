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
  /** ◌ Not started or ended: a dashed circle (state family "idle") */
  'circle-dashed': <circle cx="10" cy="10" r="7.5" strokeDasharray="3 3" />,
  /** ⌛ Waiting on someone else (state family "waiting") */
  hourglass: (
    <>
      <path d="M5.5 3h9M5.5 17h9" />
      <path d="M6.5 3c0 3.5 1.5 5 3.5 7-2 2-3.5 3.5-3.5 7M13.5 3c0 3.5-1.5 5-3.5 7 2 2 3.5 3.5 3.5 7" />
    </>
  ),
  /** ⊗ A problem: a cross in a circle (state family "problem") */
  'cross-circle': (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="m7.25 7.25 5.5 5.5m0-5.5-5.5 5.5" />
    </>
  ),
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
  // The navigation's set: one drawing per place, in the same stroke on the same grid. They stand beside a word
  // (the item's label), or, in the collapsed rail, beside a tooltip that says it.
  /** Home: a roof over a house with a door */
  home: (
    <>
      <path d="M3.5 9 10 3.5 16.5 9" />
      <path d="M5 8v8.5h10V8" />
      <path d="M8.5 16.5V12h3v4.5" />
    </>
  ),
  /** Goals: a flag on a pole */
  goal: (
    <>
      <path d="M5 3.5V17" />
      <path d="M5 4.5h9l-2 3.5 2 3.5H5" />
    </>
  ),
  /** Targets: rings around a dot */
  target: (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <circle cx="10" cy="10" r="4" />
      <circle cx="10" cy="10" r="1" {...FILLED} />
    </>
  ),
  /** Three bars of different heights */
  chart: <path d="M5 16.5V11M10 16.5V4M15 16.5V8" />,
  /** 1:1s: a month with two binding rings */
  calendar: (
    <>
      <path d="M4 5.5h12v11H4Z" />
      <path d="M4 9h12" />
      <path d="M7.5 3.5v3M12.5 3.5v3" />
    </>
  ),
  /** Feedback: a speech bubble with two lines of text */
  message: (
    <>
      <path d="M4 4.5h12v8.5H9.5L6 16.5V13H4Z" />
      <path d="M7 7.5h6M7 10h4" />
    </>
  ),
  /** Reviews: a clipboard with lines */
  clipboard: (
    <>
      <path d="M5.5 4.5h9v12h-9Z" />
      <path d="M8 3.5h4v2.5H8Z" />
      <path d="M7.5 10h5M7.5 13h3" />
    </>
  ),
  /** People: two heads and their shoulders */
  users: (
    <>
      <circle cx="7.5" cy="7" r="2.75" />
      <path d="M2.5 16.5c0-2.8 2.2-4.5 5-4.5s5 1.7 5 4.5" />
      <circle cx="13.5" cy="7.5" r="2" />
      <path d="M14 12c2 .2 3.5 1.7 3.5 4" />
    </>
  ),
  /** Insights: a rising line with an arrowhead */
  insights: (
    <>
      <path d="M3 14l4-4 3 2.5 6-6.5" />
      <path d="M12 6h4v4" />
    </>
  ),
  /** Tasks: two ticked lines */
  tasks: (
    <>
      <path d="M4 6.5l1.5 1.5L8 5" />
      <path d="M4 13.5l1.5 1.5L8 12" />
      <path d="M10.5 6.5h6M10.5 13.5h6" />
    </>
  ),
  /** Departments: a tall building beside a low one */
  building: (
    <>
      <path d="M5 16.5V4.5h7v12" />
      <path d="M12 8.5h3v8" />
      <path d="M3.5 16.5h13" />
      <path d="M7.5 7.5h2M7.5 10.5h2" />
    </>
  ),
  /** Calibration: the three-by-three grid people are placed in */
  grid: (
    <>
      <path d="M4 4h12v12H4Z" />
      <path d="M8 4v12M12 4v12M4 8h12M4 12h12" />
    </>
  ),
  /** Review cycles: two arrows chasing round */
  cycle: (
    <>
      <path d="M4.5 10A5.5 5.5 0 0 1 15.5 10" />
      <path d="M17.2 7.6 15.5 10.2 12.9 8.8" />
      <path d="M15.5 10A5.5 5.5 0 0 1 4.5 10" />
      <path d="M2.8 12.4 4.5 9.8 7.1 11.2" />
    </>
  ),
  /** Admin: three sliders */
  settings: (
    <>
      <path d="M3.5 5.5h1.8M8.7 5.5h7.8M3.5 10h7.8M14.7 10h1.8M3.5 14.5h3.3M10.2 14.5h6.3" />
      <circle cx="7" cy="5.5" r="1.7" />
      <circle cx="13" cy="10" r="1.7" />
      <circle cx="8.5" cy="14.5" r="1.7" />
    </>
  ),
  /** Collapse the sidebar: two chevrons pointing at its edge */
  collapse: <path d="M9.5 5.5 5 10l4.5 4.5M15 5.5 10.5 10l4.5 4.5" />,
  /** Open the sidebar again */
  expand: <path d="M5 5.5 9.5 10 5 14.5M10.5 5.5 15 10l-4.5 4.5" />,
  /** Help: a question mark in a circle */
  help: (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M7.9 8.1a2.2 2.2 0 1 1 3.4 1.8c-.8.5-1.3.9-1.3 1.7" />
      <circle cx="10" cy="14" r="0.9" {...FILLED} />
    </>
  ),
  /** The menu button: three lines */
  menu: <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />,
  /** Take the tour: a play triangle in a circle */
  play: (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M8.5 7v6l4.5-3Z" />
    </>
  ),
  /** A card's more menu: three dots */
  more: (
    <>
      <circle cx="5" cy="10" r="1.25" {...FILLED} />
      <circle cx="10" cy="10" r="1.25" {...FILLED} />
      <circle cx="15" cy="10" r="1.25" {...FILLED} />
    </>
  ),
  /** A drag handle: six dots, two by three */
  grip: (
    <>
      <circle cx="7.5" cy="5" r="1.25" {...FILLED} />
      <circle cx="12.5" cy="5" r="1.25" {...FILLED} />
      <circle cx="7.5" cy="10" r="1.25" {...FILLED} />
      <circle cx="12.5" cy="10" r="1.25" {...FILLED} />
      <circle cx="7.5" cy="15" r="1.25" {...FILLED} />
      <circle cx="12.5" cy="15" r="1.25" {...FILLED} />
    </>
  ),
  /** The primary action's mark */
  plus: <path d="M10 4v12M4 10h12" />,
  /** A change that went up; open a record */
  'arrow-up-right': <path d="M6 14 14 6M7.5 6H14v6.5" />,
  /** A change that went down */
  'arrow-down-left': <path d="M14 6 6 14M12.5 14H6V7.5" />,
  /** Download a file */
  download: <path d="M10 4v8M6.5 9 10 12.5 13.5 9M4.5 15.5h11" />,
  /** A filter: a funnel */
  filter: <path d="M3.5 5h13L11.5 11v4.5L8.5 17V11Z" />,
  /** A chart drawn as a line */
  'line-chart': (
    <>
      <path d="M3.5 14.5 7.5 10l3 3 6-7" />
      <path d="M13 6h3.5v3.5" />
    </>
  ),
  /** One person: a head over shoulders */
  user: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4.5 16.5c.6-3 3-4.5 5.5-4.5s4.9 1.5 5.5 4.5" />
    </>
  ),
  /** Time: a clock face */
  clock: (
    <>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 6v4l2.5 1.5" />
    </>
  ),
  /** Search: a magnifying glass */
  search: (
    <>
      <circle cx="9" cy="9" r="5.5" />
      <path d="m13.2 13.2 3.3 3.3" />
    </>
  ),
  /** Show a card's content larger: two corners pointing out */
  maximize: <path d="M11.5 4.5h4v4M8.5 15.5h-4v-4M15.5 4.5l-4.5 4.5M4.5 15.5 9 11" />,
  /** Open or close the sidebar: a window with its side panel marked off */
  sidebar: <path d="M5.5 4h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 4v12" />,
  /** ★ Beyond expectations: a filled five-point star (the pilot's top rating) */
  star: <path d="M10 2.5L11.88 7.41L17.13 7.68L13.04 10.99L14.41 16.07L10 13.2L5.59 16.07L6.96 10.99L2.87 7.68L8.12 7.41Z" fill="currentColor" />,
  /** Notifications: a bell (the pilot's top-bar bell) */
  bell: (
    <>
      <path d="M5 7.5a5 5 0 0 1 10 0c0 4.5 1.5 5.5 1.5 6h-13c0-.5 1.5-1.5 1.5-6Z" />
      <path d="M8.5 15.5a1.5 1.5 0 0 0 3 0" />
    </>
  ),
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
