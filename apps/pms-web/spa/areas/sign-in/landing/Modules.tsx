import { Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { MODULES, MODULES_SECTION } from './copy.ts';
import styles from './sections.module.css';

/** Six equal cards, one for each part of the product: the kit's Card with its header tile, a title and one line. */
export function Modules(): ReactNode {
  return (
    <section className={styles.section} aria-labelledby="landing-modules">
      <h2 id="landing-modules" className={styles.heading}>
        {MODULES_SECTION.title}
      </h2>
      <ul className={styles.modules} role="list">
        {MODULES.map((module) => (
          <Card key={module.title} as="li" icon={module.icon} heading={module.title} headingLevel={3}>
            <p className={styles.text}>{module.text}</p>
          </Card>
        ))}
      </ul>
    </section>
  );
}
