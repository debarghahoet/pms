// One-on-ones while their read loads: the routes' `pendingComponent`s, which the router shows once a load has taken 300
// ms. The page's own header, figures, tabs and list, with bars where the data's words will be, in the same boxes. Imported
// by ./area.ts, so they are in the eager bundle, not the chunk they stand in for.
import { Button, Card, SkeletonBar, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PAGE_STATES } from '../../shared/copy.ts';
import { Page } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import layout from './components/components.module.css';
import { Tiles } from './components/Tiles.tsx';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { ONE_ON_ONES } from './copy.ts';
import { actionColumnHeads, meetingColumns } from './list/columns.tsx';
import { TableCard } from './list/TableCard.tsx';
import { ActionFilters, EveryoneFilters } from './list/filters.tsx';
import styles from './meeting/meeting.module.css';
import { visibleTab } from './model.ts';

const listApi = getRouteApi('/signed-in/one-on-ones');

export function OneOnOnesPending(): ReactNode {
  const search = listApi.useSearch();
  const { session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  const tab = visibleTab(search.tab, admin);
  const columns =
    tab === 'actions'
      ? actionColumnHeads(search.owner ?? 'me').map((column) => ({ ...column, cell: () => null }))
      : meetingColumns(tab === 'everyone' ? 'everyone' : 'mine', '', session.person.id).map((column) => ({ ...column, cell: () => null }));
  return (
    <Page
      title={ONE_ON_ONES.title}
      busy
      actions={
        <Button variant="primary" isPending pendingLabel={PAGE_STATES.reloading}>
          {ONE_ON_ONES.schedule}
        </Button>
      }
    >
      <Tabs
        aria-label={ONE_ON_ONES.tabs.label}
        selectedKey={tab}
        tabs={[
          { id: 'upcoming', label: ONE_ON_ONES.tabs.upcoming },
          { id: 'past', label: ONE_ON_ONES.tabs.past },
          { id: 'actions', label: ONE_ON_ONES.tabs.actions },
          ...(admin ? [{ id: 'everyone', label: ONE_ON_ONES.tabs.everyone }] : []),
        ]}
      >
        {/* the same toolbar as the loaded tab, then the figures and the card, so nothing moves when the data arrives */}
        <Dash>
          {tab === 'actions' ? <ActionFilters owner={search.owner ?? 'me'} state={search.state ?? 'open'} /> : null}
          {tab === 'everyone' ? <EveryoneFilters when={search.when ?? 'upcoming'} /> : null}
          <Tiles figures={null} today="" me={session.person.id} />
          <TableCard heading={ONE_ON_ONES.list.card[tab === 'actions' ? 'actions' : tab === 'everyone' ? 'everyone' : tab]} caption={ONE_ON_ONES.title} columns={columns} rows={[]} rowKey={() => ''} loading />
        </Dash>
      </Tabs>
    </Page>
  );
}

/** The meeting page's boxes: two cards of rows beside each other, then two cards of notes, in the dashboard's rows. */
export function MeetingPending(): ReactNode {
  const rows = (
    <div className={layout.items}>
      {[0, 1, 2].map((row) => (
        <div key={row} className={styles.skeletonLine}>
          <SkeletonBar width={row === 0 ? '70%' : row === 1 ? '55%' : '62%'} />
        </div>
      ))}
    </div>
  );
  const notes = (width: `${number}%`): ReactNode => (
    <div className={styles.skeletonBox}>
      <SkeletonBar width={width} />
    </div>
  );
  return (
    <Page title={ONE_ON_ONES.meeting.title} busy back={{ href: '/one-on-ones', label: ONE_ON_ONES.meeting.back }} meta={<SkeletonBar width="40%" />}>
      <Dash>
        <DashRow height="chart" columns="1-1">
          <Card fixed padding="sm" heading={ONE_ON_ONES.agenda.title}>{rows}</Card>
          <Card fixed padding="sm" heading={ONE_ON_ONES.items.actionsTitle}>{rows}</Card>
        </DashRow>
        <DashRow height="panel" columns="1-1">
          <Card fixed padding="sm" heading={ONE_ON_ONES.notes.sharedTitle}>{notes('80%')}</Card>
          <Card fixed padding="sm" heading={ONE_ON_ONES.notes.privateTitle}>{notes('65%')}</Card>
        </DashRow>
      </Dash>
    </Page>
  );
}
