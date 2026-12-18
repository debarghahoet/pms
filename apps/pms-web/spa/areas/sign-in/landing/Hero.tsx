// The top of SCR-01: the headline, one line under it, the invited-only note and the sign-in, with the product preview
// beside them from 600 px, and a compact one below it. The sign-in's own controls come in as `actions`, so staging can add its persona picker there.
import type { ReactNode } from 'react';
import { SIGN_IN_PAGE } from '../copy.ts';
import type { Product } from '../../../routing/product.ts';
import { PILOT_SIGN_IN_PAGE } from './pilotCopy.ts';
import { Preview } from './Preview.tsx';
import styles from './hero.module.css';

export function Hero({ actions, product }: { actions: ReactNode; product: Product }): ReactNode {
  const words = product === 'pilot' ? PILOT_SIGN_IN_PAGE : SIGN_IN_PAGE;
  return (
    <section className={styles.hero} aria-labelledby="landing-title">
      <div className={styles.text}>
        <div className={styles.words}>
          {/* The page's h1 is its name, "Sign in", as everywhere else (docs/design/voice-and-tone.md): the headline below
              is what people see, and this is what a screen reader and the tab title say. Focusable from script, so a route
              change moves focus here (11 §15.2). */}
          <h1 id="landing-title" className={styles.name} tabIndex={-1}>
            {SIGN_IN_PAGE.title}
          </h1>
          <p className={styles.title}>{words.headline}</p>
          <p className={styles.lead}>{words.lead}</p>
          <p className={styles.note}>{SIGN_IN_PAGE.note}</p>
        </div>
        {actions}
      </div>
      <Preview product={product} />
    </section>
  );
}
