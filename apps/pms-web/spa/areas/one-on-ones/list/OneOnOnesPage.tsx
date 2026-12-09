// The list page: the three figures that matter, then Upcoming, Past and My action items (and, for an administrator,
// every meeting as a header). The tab and its filters live in the URL; the schedule dialog has its own key.
import { Button, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { istToday } from '../../../format.ts';
import { Page, PageError } from '../../../shared/layout.tsx';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import styles from '../components/components.module.css';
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
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const schedule = useSearchOverlay('schedule');
  const [today] = useState(istToday);
  const admin = session.capabilities.includes('workspace.admin');
  const tab = visibleTab(search.tab, admin);
  const me = session.person.id;

  if (data === null) {
    return (
      <Page title={ONE_ON_ONES.title}>
        <PageError>{ONE_ON_ONES.failed}</PageError>
      </Page>
    );
  }

  const openSchedule = (): void => schedule.open('new');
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
      <div className={styles.stack}>
        <Tiles figures={data.figures} today={today} me={me} viewOnly={viewOnly} />
        <div>
          <Tabs
            tour="one-on-ones.views"
            aria-label={ONE_ON_ONES.tabs.label}
            selectedKey={tab}
            tabs={[
              { id: 'upcoming', label: ONE_ON_ONES.tabs.upcoming, count: data.figures.upcoming, href: listHref({ tab: 'upcoming' }) },
              { id: 'past', label: ONE_ON_ONES.tabs.past, href: listHref({ tab: 'past' }) },
              { id: 'actions', label: ONE_ON_ONES.tabs.actions, count: data.figures.openActionItems, href: listHref({ tab: 'actions' }) },
              ...(admin ? [{ id: 'everyone', label: ONE_ON_ONES.tabs.everyone, href: listHref({ tab: 'everyone' }) }] : []),
            ]}
          >
            <div data-tour="one-on-ones.list" className="motion-rise">
              {tab === 'actions' ? (
                <ActionsPanel actions={data.actions} search={search} today={today} me={me} viewOnly={viewOnly} onSchedule={openSchedule} />
              ) : (
                <MeetingsPanel list={data.list} tab={tab} search={search} today={today} me={me} viewOnly={viewOnly} onSchedule={openSchedule} />
              )}
            </div>
          </Tabs>
        </div>
      </div>
      {/* a view-only look cannot schedule, so an address that asks for the form opens nothing */}
      {viewOnly ? null : <ScheduleDialog isOpen={schedule.value !== undefined} onOpenChange={schedule.onOpenChange} />}
    </Page>
  );
}
