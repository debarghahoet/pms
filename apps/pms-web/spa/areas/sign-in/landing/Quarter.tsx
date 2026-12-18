import type { ReactNode } from 'react';
import type { Product } from '../../../routing/product.ts';
import { QUARTER_SECTION, QUARTER_STEPS } from './copy.ts';
import { PILOT_STEPS, PILOT_STEPS_SECTION } from './pilotCopy.ts';
import styles from './sections.module.css';

/** The quarter as seven steps in order: a row from 1024 px, a column below it. */
export function Quarter({ product }: { product: Product }): ReactNode {
  const section = product === 'pilot' ? PILOT_STEPS_SECTION : QUARTER_SECTION;
  const steps: readonly string[] = product === 'pilot' ? PILOT_STEPS : QUARTER_STEPS;
  return (
    <section className={styles.section} aria-labelledby="landing-quarter">
      <h2 id="landing-quarter" className={styles.heading}>
        {section.title}
      </h2>
      <ol className={styles.steps} role="list" data-count={steps.length}>
        {steps.map((step, index) => (
          <li key={step} className={styles.step}>
            <span className={styles.number}>{index + 1}</span>
            <span className={styles.stepName}>{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
