// My KPIs while it loads: the route's `pendingComponent` (11 §11.4 rule 4): the page's own header and its two cards, with bars where the
// rows will be, in the same boxes. Imported by ./area.ts, so it is in the eager bundle.
import type { ReactNode } from 'react';
import { Page, SkeletonAction } from '../../shared/layout.tsx';
import { KpiTableCard } from './components/KpiTableCard.tsx';
import { KPIS } from './copy.ts';

export function KpisPending(): ReactNode {
  return (
    <Page title={KPIS.title} purpose={KPIS.purpose} busy actions={<SkeletonAction>{KPIS.add}</SkeletonAction>}>
      <KpiTableCard heading={KPIS.sections.assigned.title} info={KPIS.sections.assigned.info} caption={KPIS.table.assigned} who="mine" view={null} rows={[]} hrefOf={() => ''} empty="" loading />
      <KpiTableCard heading={KPIS.sections.own.title} description={KPIS.sections.own.note} caption={KPIS.table.own} who="mine" view={null} rows={[]} hrefOf={() => ''} empty="" loading />
    </Page>
  );
}
