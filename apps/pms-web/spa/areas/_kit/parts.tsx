// The small parts that keep a form short: a disclosure for the optional fields, the step indicator of a stepped form, and
// the outline that sits beside a long page. Tokens and the kit only (docs/dev/workspace-ui.md).
import { Button, Icon, ProgressBar, cx } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import styles from './kit.module.css';

export interface MoreOptionsProps {
  /** The disclosure's words: "More options". */
  label: string;
  /** Opens it, and keeps it open, while a field inside has an error to show. */
  forceOpen?: boolean;
  children: ReactNode;
}

/**
 * The optional fields of a form, behind one native disclosure. It goes last in the form, so opening it moves nothing above
 * it, and it holds open while one of its fields has a message the person has not seen.
 */
export function MoreOptions({ label, forceOpen = false, children }: MoreOptionsProps): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <details className={styles.more} open={open || forceOpen} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={styles.moreSummary}>
        <span>{label}</span>
        <span className={styles.moreChevron}>
          <Icon name="chevron" direction="down" />
        </span>
      </summary>
      {/* appears at full size and fades in (Motion): nothing animates height */}
      <div className={styles.moreBody} data-motion="arrive">
        {children}
      </div>
    </details>
  );
}

export interface StepIndicatorProps {
  /** Names the list: "Steps of the new goal". */
  label: string;
  steps: readonly string[];
  /** The step shown, from 0. */
  current: number;
  /** "Step 2 of 3", in the page's words. */
  progress: (current: number, total: number) => string;
}

/** Where the person is in a stepped form: each step's name, the done ones ticked, the current one marked. */
export function StepIndicator({ label, steps, current, progress }: StepIndicatorProps): ReactNode {
  return (
    <nav aria-label={label}>
      <p className={styles.stepNow} aria-live="polite">
        {progress(current + 1, steps.length)}
      </p>
      <ol className={styles.steps}>
        {steps.map((step, index) => (
          <li key={step} className={styles.step} data-done={index < current} {...(index === current ? { 'aria-current': 'step' as const } : {})}>
            <span className={styles.stepMark} aria-hidden="true">
              {index < current ? <Icon name="check" size="sm" /> : index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export interface OutlineItem {
  id: string;
  label: string;
  done: boolean;
}

export interface OutlineProps {
  /** Names the navigation: "Sections of this review". */
  label: string;
  items: readonly OutlineItem[];
  /** "2 of 5 sections done". */
  progress: (done: number, total: number) => string;
  /** The page's save state, in words, beside the progress: "Saved 10:42 IST". */
  status?: ReactNode;
}

/** Moves to a section: its heading takes focus, so the keyboard and a screen reader land where the page scrolled. */
function goTo(id: string): void {
  const target = document.getElementById(id);
  if (target === null) return;
  target.scrollIntoView({ block: 'start' });
  const field = target.matches('input, textarea, button, select') ? target : target.querySelector<HTMLElement>('input, textarea, button, select');
  (field ?? target).focus({ preventScroll: true });
}

/** The sections of a long page as a list that jumps to each, with how many are done: sticky beside the page from 1024 px. */
export function SectionOutline({ label, items, progress, status }: OutlineProps): ReactNode {
  const done = items.filter((item) => item.done).length;
  return (
    <nav className={styles.outline} aria-label={label}>
      <p className={styles.outlineNow}>{progress(done, items.length)}</p>
      <ProgressBar label={progress(done, items.length)} hideLabel hideValue value={items.length === 0 ? 0 : (done / items.length) * 100} size="sm" />
      {status === undefined ? null : <p className={styles.outlineStatus}>{status}</p>}
      <ul role="list" className={styles.outlineList}>
        {items.map((item) => (
          <li key={item.id}>
            <Button variant="quiet" size="sm" onPress={() => goTo(item.id)} className={cx(styles.outlineItem)} {...(item.done ? { 'data-done': true } : {})}>
              <Icon name={item.done ? 'check-circle' : 'circle'} size="sm" />
              {item.label}
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A long page's sections and its outline, side by side from 1024 px and the outline first below it. */
export function Outlined({ outline, children }: { outline: ReactNode; children: ReactNode }): ReactNode {
  return (
    <div className={styles.outlined}>
      {outline}
      <div className={styles.outlineSections}>{children}</div>
    </div>
  );
}

export interface ProgressStripProps {
  /** Names the strip: "Progress of this review". */
  label: string;
  items: readonly OutlineItem[];
  /** "3 of 6 answered". */
  progress: (done: number, total: number) => string;
  /** The button that jumps to the next section still open: "Go to: Your goals". */
  next: (label: string) => string;
}

/**
 * The progress of a long form that sits in a column of its own: how many sections are done, a bar, and one button to the next
 * that is not. It stays at the top of the column while the person scrolls. Its button's box is kept when nothing is left.
 */
export function ProgressStrip({ label, items, progress, next }: ProgressStripProps): ReactNode {
  const done = items.filter((item) => item.done).length;
  const open = items.find((item) => !item.done);
  return (
    <div className={styles.strip} role="group" aria-label={label}>
      <div className={styles.stripHead}>
        <p className={styles.outlineNow}>{progress(done, items.length)}</p>
        <span className={styles.stripAction}>
          {open === undefined ? null : (
            <Button size="sm" variant="quiet" onPress={() => goTo(open.id)}>
              {next(open.label)}
            </Button>
          )}
        </span>
      </div>
      <ProgressBar label={progress(done, items.length)} hideLabel hideValue value={items.length === 0 ? 0 : (done / items.length) * 100} size="sm" />
    </div>
  );
}
