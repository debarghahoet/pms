import type { ReactNode } from 'react';
import type { Product } from '../../../routing/product.ts';
import { AUDIENCES, AUDIENCES_SECTION } from './copy.ts';
import { PILOT_AUDIENCES } from './pilotCopy.ts';
import styles from './sections.module.css';

/** Employees, managers and HR admins: a card each, with up to three short points. */
export function Audiences({ product }: { product: Product }): ReactNode {
  const audiences = product === 'pilot' ? PILOT_AUDIENCES : AUDIENCES;
  return (
    <section className={styles.section} aria-labelledby="landing-audiences">
      <h2 id="landing-audiences" className={styles.heading}>
        {AUDIENCES_SECTION.title}
      </h2>
      <ul className={styles.audiences} role="list">
        {audiences.map((audience) => (
          <li key={audience.title} className={styles.card}>
            <h3 className={styles.cardTitle}>{audience.title}</h3>
            <ul className={styles.points} role="list">
              {audience.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
