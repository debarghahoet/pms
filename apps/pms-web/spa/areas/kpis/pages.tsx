// My KPIs (`/kpis`): the KPIs a person works on, from their manager and their own, and how this month is going. A KPI opens in a drawer
// with an address (`?kpi=`), the add form too (`?add=1`), so Back closes them and a link opens one. The screen's job is the lists.
import { Button } from '@pms/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageEmpty, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useOverlayTarget } from '../../shared/useOverlayTarget.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { SelfFeedbackBanner } from '../self-feedback/slots/SelfFeedbackBanner.tsx';
import { KpiDrawer } from './components/KpiDrawer.tsx';
import { KpiFormDrawer } from './components/KpiFormDrawer.tsx';
import { KpiTableCard } from './components/KpiTableCard.tsx';
import { KPIS } from './copy.ts';
import { allKpis } from './model.ts';

const kpisApi = getRouteApi('/signed-in/kpis');

export function KpisPage(): ReactNode {
  const { data, outOfDate } = kpisApi.useLoaderData();
  const search = kpisApi.useSearch();
  const router = useRouter();
  const viewOnly = useViewOnly();
  const kpi = useSearchOverlay('kpi');
  const edit = useSearchOverlay('edit');
  const add = useSearchOverlay('add');
  const kpis = data === null ? [] : allKpis(data);
  const opened = useOverlayTarget(kpis.find((k) => k.id === search.kpi && search.edit === undefined && search.add === undefined) ?? null);
  const editing = useOverlayTarget(kpis.find((k) => k.id === search.edit && search.add === undefined) ?? null);
  const hrefOf = (id: string): string => `/kpis?kpi=${id}`;
  // the edit form replaces the KPI's drawer in the address: a new entry, so Back returns to the drawer
  const goEdit = (id: string): void => void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, kpi: undefined, edit: id }) });

  if (data === null) {
    return (
      <Page title={KPIS.title} purpose={KPIS.purpose}>
        <PageError>{KPIS.failed}</PageError>
      </Page>
    );
  }
  const adding = search.add === '1';
  return (
    <Page
      title={KPIS.title}
      purpose={KPIS.purpose}
      actions={
        <Button variant="primary" onPress={() => add.open('1')} {...viewOnlyProps(viewOnly)}>
          {KPIS.add}
        </Button>
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <SelfFeedbackBanner />
      {kpis.length === 0 ? (
        <PageEmpty title={KPIS.empty.title} placeholder={{ kind: 'rows' }} />
      ) : (
        <>
          <KpiTableCard
            heading={KPIS.sections.assigned.title}
            info={KPIS.sections.assigned.info}
            caption={KPIS.table.assigned}
            who="mine"
            view={data}
            rows={data.assigned}
            hrefOf={(row) => hrefOf(row.id)}
            empty={KPIS.emptyAssigned}
          />
          <KpiTableCard
            heading={KPIS.sections.own.title}
            description={KPIS.sections.own.note}
            caption={KPIS.table.own}
            who="mine"
            view={data}
            rows={data.own}
            hrefOf={(row) => hrefOf(row.id)}
            empty={KPIS.emptyOwn}
          />
        </>
      )}
      <KpiDrawer kpi={opened.shown} view={data} isOpen={opened.open} onOpenChange={kpi.onOpenChange} onEdit={goEdit} />
      <KpiFormDrawer mode={{ kind: 'own', personId: data.person.id }} defaultPeriod={data.defaultPeriod} defaultCheckin={data.defaultCheckin} isOpen={adding} onClose={add.close} />
      {editing.shown === undefined ? null : <KpiFormDrawer key={editing.key} mode={{ kind: 'edit', kpi: editing.shown }} defaultPeriod={data.defaultPeriod} defaultCheckin={data.defaultCheckin} isOpen={editing.open} onClose={edit.close} />}
    </Page>
  );
}
