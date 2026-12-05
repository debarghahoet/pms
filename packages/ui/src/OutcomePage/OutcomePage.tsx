import type { ReactElement, ReactNode } from 'react';
import styles from './OutcomePage.module.css';

export interface OutcomePageProps {
  /** The outcome in 09's words ("Page not found"): the page's one `<h1>`, and its title "[Outcome] · PMS". */
  title: string;
  /** One or two sentences: what happened, why if known, and what to do (09 §9.5). Phrasing content. */
  children: ReactNode;
  /** One or two actions, as Buttons or Links. */
  actions?: ReactNode;
}

/**
 * CMP-71: a page that is only an outcome (sign-in outcomes, 404, 403, paused, unreachable). It fills
 * AppShell's `<main>`, which the shell owns, so a page has one `main` landmark whichever shell holds it.
 */
export function OutcomePage({ title, children, actions }: OutcomePageProps): ReactElement {
  return (
    <div className={styles.root} data-component="outcome-page">
      <div className={styles.message}>
        {/* focusable from script, so a route change or an in-place outcome can move focus here (11 §15.2) */}
        <h1 className={styles.title} tabIndex={-1}>
          {title}
        </h1>
        <p>{children}</p>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}
