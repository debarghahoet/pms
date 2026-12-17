// The insights area's chunk. One page, `/insights`, with a tab for the overview and one for the people, a department
// filter and a sort, both in the query string, and the people behind a figure (`?figure=`) or one person's figures
// (`?person=`) in a drawer over the page. The data comes with the route (its loader), so the page renders once, with
// it; the drawers filter the same answer. Nothing here writes: Download CSV makes a file of what is on screen, in the
// browser, so it works as it is while an admin views as someone.
import { InlineMessage, Tabs } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type ReactNode, Suspense, useState } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { DownloadButton } from './components/DownloadButton.tsx';
import { Dash } from '../_kit/dash.tsx';
import { InsightsFilters } from './components/filters/InsightsFilters.tsx';
import { OverviewTab } from './components/overview/OverviewTab.tsx';
import { PeopleLoading } from './components/people/PeopleLoading.tsx';
import { INSIGHTS, type InsightsTab } from './copy.ts';
import { FIGURES, insightsHref, type InsightsSearch } from './search.ts';
import { FigureDrawer, PeopleTab, PersonDrawer } from './lazy.ts';
import { searchItems, sortItems } from './sort.ts';
import { INSIGHTS_TABS } from './tabs.ts';

const insightsApi = getRouteApi('/signed-in/insights');

export function InsightsPage(): ReactNode {
  const { data, outOfDate } = insightsApi.useLoaderData();
  const search = insightsApi.useSearch();
  const navigate = useNavigate();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const figureOverlay = useSearchOverlay('figure');
  const personOverlay = useSearchOverlay('person');
  const tab: InsightsTab = search.tab ?? 'overview';
  // the People tab's search: what is typed filters the table at once; it is not kept in the address
  const [text, setText] = useState('');

  if (data === null) {
    return (
      <Page title={INSIGHTS.title} purpose={INSIGHTS.purpose[tab]}>
        <PageError>{INSIGHTS.failed}</PageError>
      </Page>
    );
  }

  const go = (change: Partial<InsightsSearch>): void => void navigate({ href: insightsHref(search, { figure: undefined, person: undefined, ...change }) });
  const sorted = sortItems(data.items, search.sort, search.dir);
  const searching = tab === 'people' && text.trim() !== '';
  const rows = searching ? searchItems(sorted, text) : sorted;
  const department = data.departments.find((d) => d.id === data.departmentId)?.name ?? null;
  const figure = FIGURES.find((key) => key === figureOverlay.value);
  // an admin may add the first people; while viewing as someone nothing can be added, so there is nothing to offer
  const canAdd = session.capabilities.includes('workspace.admin') && !viewOnly;
  const onAddPeople = canAdd ? (): void => void navigate({ to: '/people' }) : undefined;
  const onShowAllDepartments = (): void => go({ department: undefined });

  return (
    <Page title={INSIGHTS.title} purpose={INSIGHTS.purpose[tab]} actions={<DownloadButton rows={rows} />}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <div>
        <Tabs tour="insights.views" aria-label={INSIGHTS.tabs.label} tabs={INSIGHTS_TABS} selectedKey={tab} onSelectionChange={(key) => go({ tab: key === 'people' ? 'people' : undefined })}>
          <Dash>
            <InsightsFilters scope={INSIGHTS.scope(data.people, department)} departments={data.departments} department={search.department} onChange={go} {...(tab === 'people' ? { search: { text, onChange: setText } } : {})} />
            {data.truncated ? <InlineMessage variant="warning">{INSIGHTS.truncated(data.items.length, data.people)}</InlineMessage> : null}
            {tab === 'people' ? (
              <Suspense fallback={<PeopleLoading />}>
                <PeopleTab rows={rows} search={search} onSort={go} onAddPeople={onAddPeople} onShowAllDepartments={onShowAllDepartments} searching={searching} onClearSearch={() => setText('')} />
              </Suspense>
            ) : (
              <OverviewTab
                data={data}
                search={search}
                onAddPeople={onAddPeople}
                everyone={session.capabilities.includes('workspace.admin')}
                onOpenGoals={() => void navigate({ to: '/goals' })}
                onShowAllDepartments={onShowAllDepartments}
              />
            )}
          </Dash>
        </Tabs>
      </div>
      <Suspense fallback={null}>
        <FigureDrawer figure={figure} items={data.items} onOpenChange={figureOverlay.onOpenChange} />
        <PersonDrawer id={figure === undefined ? personOverlay.value : undefined} items={data.items} onOpenChange={personOverlay.onOpenChange} />
      </Suspense>
    </Page>
  );
}
