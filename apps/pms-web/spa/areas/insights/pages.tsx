// The insights area's chunk. One page, `/insights`, with a tab for the overview and one for the people, a department
// filter and a sort, both in the query string, and the people behind a figure (`?figure=`) or one person's figures
// (`?person=`) in a drawer over the page. The data comes with the route (its loader), so the page renders once, with
// it; the drawers filter the same answer. Nothing here writes: Download CSV makes a file of what is on screen, in the
// browser, so it works as it is while an admin views as someone.
import type { WsInsightsOverview } from '@pms/contracts/api';
import { Button, DataTable, InlineMessage, Tabs, toast } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { istToday } from '../../format.ts';
import { Page, PageEmpty, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { INSIGHTS, type InsightsTab } from './copy.ts';
import { FigureDrawer, PersonDrawer } from './drawer.tsx';
import styles from './insights.module.css';
import { FIGURES, insightsCsv, insightsHref, type InsightsSearch, sortItems } from './model.ts';
import { InsightsFilters, OverviewBody, PEOPLE_COLUMNS } from './parts.tsx';
import { INSIGHTS_TABS } from './skeleton.tsx';

const insightsApi = getRouteApi('/signed-in/insights');

/** How long the file's address lives. */
const REVOKE_AFTER_MS = 4000;

/** A file made in the browser from what is on screen; nothing is sent anywhere. */
function saveFile(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS); // not at once: some browsers start the download after the click returns
}

/** True when there is nothing to measure yet: no goal, target, one-on-one, feedback request or review. */
function isBare(o: WsInsightsOverview): boolean {
  return o.goals.active + o.goals.awaitingApproval === 0 && o.targets.count === 0 && o.oneOnOnes.held === 0 && o.oneOnOnes.previousHeld === 0 && o.feedback.asked === 0 && o.reviews.total === 0;
}

export function InsightsPage(): ReactNode {
  const { data, outOfDate } = insightsApi.useLoaderData();
  const search = insightsApi.useSearch();
  const navigate = useNavigate();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const figureOverlay = useSearchOverlay('figure');
  const personOverlay = useSearchOverlay('person');
  const tab: InsightsTab = search.tab ?? 'overview';

  if (data === null) {
    return (
      <Page title={INSIGHTS.title}>
        <PageError>{INSIGHTS.failed}</PageError>
      </Page>
    );
  }

  const go = (change: Partial<InsightsSearch>): void => void navigate({ href: insightsHref(search, { figure: undefined, person: undefined, ...change }) });
  const rows = sortItems(data.items, search.sort, search.dir);
  const department = data.departments.find((d) => d.id === data.departmentId)?.name ?? null;
  const download = (): void => {
    saveFile(insightsCsv(rows), INSIGHTS.csv.file(istToday()));
    toast.success(INSIGHTS.csv.done(rows.length));
  };
  const figure = FIGURES.find((key) => key === figureOverlay.value);
  const isAdmin = session.capabilities.includes('workspace.admin');

  // an admin may add the first people; while viewing as someone nothing can be added, so there is nothing to offer
  const canAdd = isAdmin && !viewOnly;
  const addPeople = (): void => void navigate({ to: '/people' });
  // a department with nobody in it (a stale link, or one outside a manager's reach): the way out is every department
  const noneHere = (level: 2 | 3) => (
    <PageEmpty title={INSIGHTS.people.none.title} level={level} reserveRows={6} action={<Button onPress={() => go({ department: undefined })}>{INSIGHTS.people.none.action}</Button>}>
      {INSIGHTS.people.none.body}
    </PageEmpty>
  );
  const empty =
    search.department !== undefined ? (
      noneHere(3)
    ) : (
      <PageEmpty title={INSIGHTS.people.none.addTitle} level={3} reserveRows={6} {...(canAdd ? { action: <Button onPress={addPeople}>{INSIGHTS.people.none.add}</Button> } : {})}>
        {INSIGHTS.people.none.addBody}
      </PageEmpty>
    );

  const bare = isBare(data);
  const overview = search.department !== undefined && data.people === 0 ? (
    noneHere(2)
  ) : bare ? (
    <PageEmpty
      title={INSIGHTS.empty.title}
      level={2}
      action={
        canAdd && data.people <= 1 ? (
          <Button onPress={addPeople}>{INSIGHTS.people.none.add}</Button>
        ) : (
          <Button onPress={() => void navigate({ to: '/goals' })}>{INSIGHTS.empty.action}</Button>
        )
      }
    >
      {INSIGHTS.empty.body}
    </PageEmpty>
  ) : (
    <OverviewBody overview={data} search={search} />
  );

  const body = (
    <div className={styles.stack} data-tour="insights.list">
      <div className={styles.bar}>
        <p className={styles.scope}>{INSIGHTS.scope(data.people, department)}</p>
        <InsightsFilters tab={tab} departments={data.departments} department={search.department} sort={search.sort} dir={search.dir} onChange={go} />
      </div>
      {data.truncated ? <InlineMessage variant="warning">{INSIGHTS.truncated(data.items.length, data.people)}</InlineMessage> : null}
      {tab === 'people' ? (
        <DataTable
          caption={INSIGHTS.people.caption}
          columns={PEOPLE_COLUMNS}
          rows={rows}
          rowKey={(row) => row.person.id}
          rowHref={(row) => insightsHref(search, { person: row.person.id, figure: undefined })}
          empty={empty}
        />
      ) : (
        overview
      )}
    </div>
  );

  return (
    <Page
      title={INSIGHTS.title}
      actions={
        <Button variant="primary" data-tour="insights.primary" onPress={download}>
          {INSIGHTS.download}
        </Button>
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <div data-tour="insights.views">
        <Tabs
          aria-label={INSIGHTS.tabs.label}
          tabs={INSIGHTS_TABS}
          selectedKey={tab}
          onSelectionChange={(key) => go({ tab: key === 'people' ? 'people' : undefined })}
        >
          {body}
        </Tabs>
      </div>
      <FigureDrawer figure={figure} items={data.items} onOpenChange={figureOverlay.onOpenChange} />
      <PersonDrawer id={figure === undefined ? personOverlay.value : undefined} items={data.items} onOpenChange={personOverlay.onOpenChange} />
    </Page>
  );
}
