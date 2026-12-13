import { type MouseEvent, type ReactElement, type Ref, useId } from 'react';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Link } from '../Link/Link.tsx';
import '../motion.css';
import styles from './ErrorSummary.module.css';

export interface FormError {
  /** The `id` of the field's control, or of a group such as a RadioGroup: its link moves focus there (3.3.1). */
  fieldId: string;
  /** The same words as the field's own message (09 §9.5). */
  message: string;
}

export interface ErrorSummaryProps {
  errors: readonly FormError[];
  /** FormShell focuses it after a failed submit (09 §11.3 #5: "error summary first in focus"). */
  ref?: Ref<HTMLDivElement>;
}

const CONTROL = 'input, textarea, select, button, [tabindex]';

/**
 * Focuses the field's control (a group's checked or first radio), then scrolls its whole Field into
 * view, label first; the page's scroll padding keeps it clear of the sticky header (11 §11.8).
 */
function goToField(fieldId: string): void {
  const target = document.getElementById(fieldId);
  if (!target) return;
  const control = target.matches(CONTROL)
    ? target
    : (target.querySelector<HTMLElement>('input:checked') ?? target.querySelector<HTMLElement>(CONTROL));
  control?.focus({ preventScroll: true });
  (target.closest('[data-component]') ?? target).scrollIntoView({ block: 'start' });
}

/** The links go by focus, not by the URL: no hash in the history and no router navigation. */
function stayOnPage(event: MouseEvent): void {
  event.preventDefault();
}

/**
 * CMP-21. After a failed submit, the list of what to fix, each a link to its field. Renders nothing
 * while there are no errors. FormShell inserts it in the submit's own task (11 §11.10, SP-7).
 */
export function ErrorSummary({ errors, ref }: ErrorSummaryProps): ReactElement | null {
  const headingId = useId();
  if (errors.length === 0) return null;
  return (
    <div ref={ref} role="group" aria-labelledby={headingId} tabIndex={-1} className={styles.root} data-component="error-summary" data-motion="rise">
      <h2 id={headingId} className={styles.heading}>
        <Icon name="error" className={cx(styles.icon)} />
        There's a problem
      </h2>
      <ul className={styles.list} onClickCapture={stayOnPage}>
        {errors.map((error, index) => (
          // keyed by place too: one field can have two messages
          <li key={`${String(index)} ${error.fieldId}`}>
            <Link variant="standalone" href={`#${error.fieldId}`} onPress={() => goToField(error.fieldId)}>
              {error.message}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
