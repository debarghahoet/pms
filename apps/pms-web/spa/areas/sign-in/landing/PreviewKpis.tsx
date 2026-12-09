import type { ReactNode } from 'react';
import { PREVIEW } from './copy.ts';
import styles from './preview.module.css';

/** The up arrow a rise is drawn with: Manrope has no arrow glyphs, so it is a shape. */
function Up(): ReactNode {
  return (
    <svg className={styles.arrow} viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d="M6 10V2m0 0L2.5 5.5M6 2l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Three tiles as the product's KPI strip has them: a label, the value, then the change and what it is against. */
export function PreviewKpis(): ReactNode {
  return (
    <ul className={styles.kpis} role="list">
      {PREVIEW.kpis.map((kpi) => (
        <li key={kpi.label} className={styles.tile} data-tone={kpi.tone}>
          <span className={styles.label}>{kpi.label}</span>
          <span className={styles.value}>
            {kpi.value}
            {kpi.unit ? <span className={styles.unit}>{kpi.unit}</span> : null}
          </span>
          <span className={styles.change}>
            <span className={styles.chip}>
              <Up />
              {kpi.delta}
            </span>
            <span className={styles.note}>{kpi.note}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
