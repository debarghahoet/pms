// My KPIs (`/kpis`). A stub from the foundation: the title, the purpose line and an empty state. The KPI slice builds the page.
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { SelfFeedbackBanner } from '../self-feedback/slots/SelfFeedbackBanner.tsx';
import { KPIS } from './copy.ts';

export function KpisPage(): ReactNode {
  return (
    <Page title={KPIS.title} purpose={KPIS.purpose}>
      <SelfFeedbackBanner />
      <PageEmpty title={KPIS.empty.title} placeholder={{ kind: 'rows' }} />
    </Page>
  );
}
