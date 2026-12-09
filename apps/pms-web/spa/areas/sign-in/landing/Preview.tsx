// The hero's product preview (SCR-01): a KPI strip, a goal hierarchy and an area chart, drawn from HTML, CSS and SVG
// with invented data. It is decoration: hidden from assistive technology and inert, so it adds no stop to the page.
import type { ReactNode } from 'react';
import { PreviewChart } from './PreviewChart.tsx';
import { PreviewGoals } from './PreviewGoals.tsx';
import { PreviewKpis } from './PreviewKpis.tsx';
import styles from './preview.module.css';

export function Preview(): ReactNode {
  return (
    <div className={styles.preview} aria-hidden="true" inert data-component="landing-preview">
      <PreviewKpis />
      <div className={styles.row}>
        <PreviewGoals />
        <PreviewChart />
      </div>
    </div>
  );
}
