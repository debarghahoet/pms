// Notifications (`/notifications`): the person's own items, newest first, Unread or All; "Mark all read" in the header; for an admin the Email panel at the foot.
// The list comes with the route (its loader), so the page renders once, with it. Opening an item opens what it is about and marks it read.
import { Button } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { InboxCard } from './components/InboxCard.tsx';
import { Views } from './components/Views.tsx';
import { NOTIFICATIONS as COPY } from './copy.ts';
import { EmailSettingsPanel } from './EmailSettingsPanel.tsx';
import { viewOf } from './model.ts';
import { useMarkRead, useReadAll } from './mutations.ts';

const api = getRouteApi('/signed-in/notifications');

export function NotificationsPage(): ReactNode {
  const { data, outOfDate } = api.useLoaderData();
  const { show = 'unread' } = api.useSearch();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const readAll = useReadAll();
  const markRead = useMarkRead();
  const [now] = useState(Date.now);
  const admin = session.capabilities.includes('workspace.admin');

  if (data === null) {
    return (
      <Page title={COPY.title} purpose={COPY.purpose}>
        <PageError>{COPY.failed}</PageError>
      </Page>
    );
  }
  const items = viewOf(data.items, show);
  return (
    <Page
      title={COPY.title}
      purpose={COPY.purpose}
      actions={
        <Button variant="secondary" isPending={readAll.isPending} pendingLabel={COPY.marking} {...viewOnlyProps(viewOnly)} onPress={() => readAll.mutate()}>
          {COPY.markAll}
        </Button>
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <Dash>
        <Views show={show} />
        <DashRow height="chart" columns="1">
          <InboxCard items={items} now={now} message={items.length === 0 ? COPY.empty[show] : undefined} onOpen={viewOnly ? undefined : markRead} />
        </DashRow>
        {admin ? <EmailSettingsPanel /> : null}
      </Dash>
    </Page>
  );
}
