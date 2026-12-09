import { Icon } from '@pms/ui';
import type { ReactNode } from 'react';
import { MODULES, MODULES_SECTION } from './copy.ts';
import styles from './sections.module.css';

/** Six equal cards, one for each part of the product: a header tile, a title and one line. */
export function Modules(): ReactNode {
  return (
    <section className={styles.section} aria-labelledby="landing-modules">
      <h2 id="landing-modules" className={styles.heading}>
        {MODULES_SECTION.title}
      </h2>
      <ul className={styles.modules} role="list">
        {MODULES.map((module) => (
          <li key={module.title} className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.tile} aria-hidden="true">
                <Icon name={module.icon} size="sm" />
              </span>
              <h3 className={styles.cardTitle}>{module.title}</h3>
            </div>
            <p className={styles.text}>{module.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
