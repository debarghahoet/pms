// The list page: the page's one action, the tabs (Upcoming, Past, My action items and, for an administrator, every meeting), and
// under the chosen tab the toolbar, the three figures and the table card. The tab and its filters live in the URL; the schedule
// dialog has its own key.
import { Button, EmptyCard, Tabs } from '@pms/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { istToday } from '../../../format.ts';
import { Page, PageError } from '../../../shared/layout.tsx';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { Tiles } from '../components/Tiles.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { listHref, visibleTab } from '../model.ts';
import { ActionsPanel } from './ActionsPanel.tsx';
import { MeetingsPanel } from './MeetingsPanel.tsx';
import { ScheduleDialog } from './ScheduleDialog.tsx';

const listApi = getRouteApi('/signed-in/one-on-ones');

export function OneOnOnesPage(): ReactNode {
  const { data, outOfDate } = listApi.useLoaderData();
  const search = listApi.useSearch();
  const router = useRouter();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const schedule = useSearchOverlay('schedule');
  const [today] = useState(istToday);
  const admin = session.capabilities.includes('workspace.admin');
  const tab = visibleTab(search.tab, admin);
  const me = session.person.id;
  const openSchedule = (): void => schedule.open('new');
  const tiles = data === null ? null : <Tiles figures={data.figures} today={today} me={me} />;
  const tabs = [
    { id: 'upcoming', label: ONE_ON_ONES.tabs.upcoming, href: listHref({ tab: 'upcoming' }) },
    { id: 'past', label: ONE_ON_ONES.tabs.past, href: listHref({ tab: 'past' }) },
    { id: 'actions', label: ONE_ON_ONES.tabs.actions, href: listHref({ tab: 'actions' }) },
    ...(admin ? [{ id: 'everyone', label: ONE_ON_ONES.tabs.everyone, href: listHref({ tab: 'everyone' }) }] : []),
  ];
  return (
    <Page
      title={ONE_ON_ONES.title}
      actions={
        <Button variant="primary" data-tour="one-on-ones.primary" {...viewOnlyProps(viewOnly)} onPress={openSchedule}>
          {ONE_ON_ONES.schedule}
        </Button>
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <Tabs tour="one-on-ones.views" aria-label={ONE_ON_ONES.tabs.label} selectedKey={tab} tabs={tabs}>
        <Dash>
          {data === null ? (
            <DashRow height="chart" columns="1">
              <EmptyCard heading={ONE_ON_ONES.list.card[tab === 'actions' ? 'actions' : tab]} icon="calendar" message={ONE_ON_ONES.failed} action={{ label: ONE_ON_ONES.list.tryAgain, onPress: () => void router.invalidate() }} />
            </DashRow>
          ) : (
            <>
              {tab === 'actions' ? (
                <ActionsPanel actions={data.actions} search={search} today={today} me={me} viewOnly={viewOnly} onSchedule={openSchedule} tiles={tiles} />
              ) : (
                <MeetingsPanel list={data.list} tab={tab} search={search} today={today} me={me} viewOnly={viewOnly} onSchedule={openSchedule} tiles={tiles} />
              )}
            </>
          )}
        </Dash>
      </Tabs>
      {/* a view-only look cannot schedule, so an address that asks for the form opens nothing */}
      {viewOnly ? null : <ScheduleDialog isOpen={schedule.value !== undefined} onOpenChange={schedule.onOpenChange} />}
    </Page>
  );
}
