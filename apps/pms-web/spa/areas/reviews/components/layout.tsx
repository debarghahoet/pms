// The blocks every reviews screen is built from (see layout.module.css): a stack at one of four gaps, the two muted text
// sizes, and a row of buttons. Small, because the skeletons import them.
import type { ReactNode } from 'react';
import styles from './layout.module.css';

export interface StackProps {
  /** `section` 32 apart, `body` 16 (a heading and its block), `block` 12 (the items of a block, the default), `tight` 8, `line` 4 (the lines of one item). */
  gap?: 'section' | 'body' | 'block' | 'tight' | 'line';
  /** `aside` for a complementary landmark: give it an `aria-label`. */
  as?: 'div' | 'aside';
  'aria-label'?: string;
  children?: ReactNode;
}

/** Children in one column at a gap from the spacing tokens. */
export function Stack({ gap = 'block', as: Tag = 'div', children, ...aria }: StackProps): ReactNode {
  return (
    <Tag className={styles.stack} data-gap={gap} {...aria}>
      {children}
    </Tag>
  );
}

export interface TextProps {
  /** `span` by default for Muted, `p` for Note. */
  as?: 'span' | 'p';
  /** Names the text for a control's `disabledReasonId` or `aria-describedby`. */
  id?: string;
  'aria-live'?: 'polite';
  children?: ReactNode;
}

/** Small supporting text in the muted colour, in a row, a table or a card: a date, a note, "None yet". 12. */
export function Muted({ as: Tag = 'span', ...rest }: TextProps): ReactNode {
  return <Tag className={styles.muted} {...rest} />;
}

/** Helper text in a form, and the reason a button is off: 13 muted. `span` by default, `p` for a line of its own. */
export function Hint({ as: Tag = 'span', ...rest }: TextProps): ReactNode {
  return <Tag className={styles.hint} {...rest} />;
}

/** A line of body text in the muted colour: what a card or a section's content says in a sentence. */
export function Note({ as: Tag = 'p', ...rest }: TextProps): ReactNode {
  return <Tag className={styles.note} {...rest} />;
}

/** Buttons side by side, wrapping on a narrow screen. */
export function ButtonRow({ children }: { children?: ReactNode }): ReactNode {
  return <div className={styles.buttons}>{children}</div>;
}

/** Chips on one line that wraps, a chip high whether or not it has any. */
export function ChipRow({ children }: { children?: ReactNode }): ReactNode {
  return <div className={styles.chips}>{children}</div>;
}

/** For a `CardGrid`'s `className`: its children rise one after the other (the `motion-rise` class on each). */
export const STAGGER = styles.stagger as string;
