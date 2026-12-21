// Notifications while the list loads: the route's `pendingComponent` (11 §11.4 rule 4), in the eager bundle. The header is the page's own; the switch row
// and the list after it are the shared list's, in its loading state (the same boxes, with bars where the rows' words will be).
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page } from '../../shared/layout.tsx';
import { Dash } from '../_kit/dash.tsx';
import { NotificationsList } from './components/NotificationsList.tsx';
import { NOTIFICATIONS as COPY } from './copy.ts';

const nothing = (): void => undefined;
const notificationsApi = getRouteApi('/signed-in/notifications');

export function NotificationsPending(): ReactNode {
  const { show = 'unread' } = notificationsApi.useSearch();
  return (
    <Page title={COPY.title} purpose={COPY.purpose} reserveMeta busy>
      <Dash>
        <NotificationsList variant="page" show={show} onShowChange={nothing} items={null} now={0} onMarkAll={nothing} />
      </Dash>
    </Page>
  );
}
