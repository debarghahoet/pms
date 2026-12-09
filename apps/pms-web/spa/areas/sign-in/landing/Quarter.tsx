import type { ReactNode } from 'react';
import { QUARTER_SECTION, QUARTER_STEPS } from './copy.ts';
import styles from './sections.module.css';

/** The quarter as seven steps in order: a row from 1024 px, a column below it. */
export function Quarter(): ReactNode {
  return (
    <section className={styles.section} aria-labelledby="landing-quarter">
      <h2 id="landing-quarter" className={styles.heading}>
        {QUARTER_SECTION.title}
      </h2>
      <ol className={styles.steps} role="list">
        {QUARTER_STEPS.map((step, index) => (
          <li key={step} className={styles.step}>
            <span className={styles.number}>{index + 1}</span>
            <span className={styles.stepName}>{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
