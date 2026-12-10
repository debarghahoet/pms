import { KpiStripItem } from '@pms/ui';
import type { ReactNode } from 'react';
import { PREVIEW } from './copy.ts';
import styles from './preview.module.css';

/**
 * Three tiles as the product's KPI strip draws them: the kit's tile and its Delta, so a rise in a good measure is green here as it is in the
 * app. The preview is decorative (hidden and inert), so the tiles carry no links and do not count up.
 */
export function PreviewKpis(): ReactNode {
  return (
    <div className={styles.kpis}>
      {PREVIEW.kpis.map((kpi) => (
        <KpiStripItem
          key={kpi.label}
          label={kpi.label}
          value={kpi.value}
          {...(kpi.unit === '' ? {} : { unit: kpi.unit })}
          tone={kpi.tone}
          delta={{ value: kpi.delta, period: PREVIEW.period, ...(kpi.deltaUnit === '' ? {} : { unit: kpi.deltaUnit }) }}
        />
      ))}
    </div>
  );
}
