// The frames the people area's screens are built in. Each is one box with one job, so a view, a list, a form and a
// titled block are the same everywhere and a skeleton can stand in the same boxes.
import { cx } from '@pms/ui';
import { type FormEvent, type ReactNode, useEffect, useRef } from 'react';
import styles from './layout.module.css';

/** A view's content: a toolbar, a list and its pager, 24 apart. */
export function ViewStack({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.stack}>{children}</div>;
}

/** The box a list sits in: as tall as its skeleton, so a table that loads, fails or is empty moves nothing below it. */
export function ListBox({ children }: { children: ReactNode }): ReactNode {
  return (
    <div data-tour="people.list" className={cx(styles.listBox, 'motion-rise')}>
      {children}
    </div>
  );
}

/** A failed list's message, in a box as tall as the list's skeleton. */
export function ListState({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.listState}>{children}</div>;
}

export interface FormStackProps {
  /** The id a footer's submit button names in its `form` attribute. */
  id: string;
  onSubmit: (event: FormEvent) => void;
  children: ReactNode;
}

/** A form's fields, 16 apart. Checked by the screen, not the browser, so every message is in the screen's words. */
export function FormStack({ id, onSubmit, children }: FormStackProps): ReactNode {
  return (
    <form id={id} className={styles.form} onSubmit={onSubmit} noValidate>
      {children}
    </form>
  );
}

/** The same boxes as a form's, for what stands in its place while it loads. */
export function FieldStack({ busy = false, children }: { busy?: boolean; children: ReactNode }): ReactNode {
  return (
    <div className={styles.form} {...(busy ? { 'aria-busy': true } : {})}>
      {children}
    </div>
  );
}

/** Two short fields side by side from 600 px, one above the other below it. */
export function FieldPair({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.pair}>{children}</div>;
}

/** A row of chips, wrapping, a chip high even when it is empty. */
export function ChipRow({ children }: { children: ReactNode }): ReactNode {
  return <span className={styles.chips}>{children}</span>;
}

export interface BlockProps {
  title: string;
  /** The title's heading level: one below the heading that holds the block (the page's 2, a drawer's title's 3). */
  level: 2 | 3;
  /** Move focus to the title when the block appears: a drawer step that replaced the button that was pressed. */
  focusTitle?: boolean;
  children?: ReactNode;
}

/** A titled block of a panel: a heading, then its content, 8 apart. */
export function Block({ title, level, focusTitle = false, children }: BlockProps): ReactNode {
  const Heading = `h${level}` as const;
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) ref.current?.focus();
  }, [focusTitle]);
  return (
    <div className={styles.block}>
      <Heading ref={ref} className={styles.blockTitle} {...(focusTitle ? { tabIndex: -1 } : {})}>
        {title}
      </Heading>
      {children}
    </div>
  );
}
