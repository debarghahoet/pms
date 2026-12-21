// Notifications (`/notifications`): the secondary place to read them (the bell's popover is the first, ui-standards 3.8a): "See all", the page email links
// open, and for an admin the Reminders and Email panels at the foot. The shared list (components/NotificationsList.tsx) is the popover's too: the switch
// with "Mark all read" at its end, then the person's own items, newest first. The list comes with the route (its loader), so the page renders once, with
// it. Opening an item opens what it is about and marks it read.
import { Card } from '@pms/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { Dash } from '../_kit/dash.tsx';
import { NotificationsList } from './components/NotificationsList.tsx';
import { RunReminders } from './components/RunReminders.tsx';
import { NOTIFICATIONS as COPY } from './copy.ts';
import { RUN_REMINDERS as RUN } from './runCopy.ts';
import { EmailSettingsPanel } from './EmailSettingsPanel.tsx';
import { isUnread, notificationsHref } from './model.ts';
import { useMarkRead, useReadAll } from './mutations.ts';

const route = getRouteApi('/signed-in/notifications');

export function NotificationsPage(): ReactNode {
  const { data, outOfDate } = route.useLoaderData();
  const { show = 'unread' } = route.useSearch();
  const router = useRouter();
  const { api, queryClient, session } = useWorkspace();
  const env = { api, queryClient };
  const viewOnly = useViewOnly();
  const readAll = useReadAll(env);
  const markRead = useMarkRead(env);
  const [now] = useState(Date.now);
  const admin = session.capabilities.includes('workspace.admin');

  if (data === null) {
    return (
      <Page title={COPY.title} purpose={COPY.purpose}>
        <PageError>{COPY.failed}</PageError>
      </Page>
    );
  }
  return (
    <Page title={COPY.title} purpose={COPY.purpose} meta={COPY.panel.unread(data.unread)} reserveMeta>
      {outOfDate ? <PageError variant="warning" /> : null}
      <Dash>
        <NotificationsList
          variant="page"
          show={show}
          onShowChange={(next) => void router.navigate({ href: notificationsHref(next), replace: true })}
          items={data.items}
          now={now}
          onOpen={(item) => {
            if (!viewOnly && isUnread(item)) markRead(item.id);
          }}
          onMarkAll={() => readAll.mutate()}
          marking={readAll.isPending}
          viewOnly={viewOnly}
        />
        {admin && import.meta.env.MODE !== 'production' ? (
          <Card as="section" padding="sm" icon="bell" heading={RUN.heading}>
            <RunReminders env={env} />
          </Card>
        ) : null}
        {/* the popover's "Email settings" link lands here */}
        {admin ? (
          <div id="email-settings">
            <EmailSettingsPanel />
          </div>
        ) : null}
      </Dash>
    </Page>
  );
}
