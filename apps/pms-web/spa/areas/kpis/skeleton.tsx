// My KPIs while it loads: the route's `pendingComponent` (11 §11.4 rule 4). A stub from the foundation, which the KPI slice fills with the page's boxes.
import type { ReactNode } from 'react';
import { Page } from '../../shared/layout.tsx';
import { KPIS } from './copy.ts';

export function KpisPending(): ReactNode {
  return <Page title={KPIS.title} purpose={KPIS.purpose} busy />;
}
