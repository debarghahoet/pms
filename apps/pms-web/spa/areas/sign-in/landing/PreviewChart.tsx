import type { ReactNode } from 'react';
import { PREVIEW } from './copy.ts';
import { HEIGHT, WIDTH, areaPath, linePath, pointsOf } from './chartPath.ts';
import styles from './preview.module.css';

const GRADIENT = 'landing-area';

/**
 * Average progress through the quarter: an area under the line, with one callout on the latest week. The plot fills the
 * card, so the drawing stretches (strokes don't) and the marker and the callout are HTML, anchored in `.plot` at the
 * latest point's place: 8 of 12 weeks across and 72 of 100 up.
 */
export function PreviewChart(): ReactNode {
  const { title, weeks, length, ticks, callout } = PREVIEW.chart;
  const points = pointsOf(weeks, length);
  return (
    <div className={styles.card}>
      <p className={styles.cardTitle}>{title}</p>
      <div className={styles.plot}>
        <svg className={styles.chart} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={GRADIENT} x1="0" y1="0" x2="0" y2="1">
              <stop className={styles.top} offset="0" stopOpacity="0.28" />
              <stop className={styles.top} offset="1" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath(points)} fill={`url(#${GRADIENT})`} />
          <path className={styles.line} d={linePath(points)} fill="none" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span className={styles.marker} />
        <span className={styles.callout}>{callout}</span>
      </div>
      <ul className={styles.ticks} role="list">
        {ticks.map((tick) => (
          <li key={tick}>{tick}</li>
        ))}
      </ul>
    </div>
  );
}
