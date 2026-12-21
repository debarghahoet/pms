// Notifications while the list loads: the route's `pendingComponent` (11 §11.4 rule 4), in the eager bundle. The header is the page's own; the toolbar
// and the card after it have the page's boxes, with bars where the rows' words will be.
import type { ReactNode } from 'react';
import { Page, SkeletonAction } from '../../shared/layout.tsx';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { InboxCard } from './components/InboxCard.tsx';
import { Views } from './components/Views.tsx';
import { NOTIFICATIONS as COPY } from './copy.ts';

export function NotificationsPending(): ReactNode {
  return (
    <Page title={COPY.title} purpose={COPY.purpose} busy actions={<SkeletonAction variant="secondary">{COPY.markAll}</SkeletonAction>}>
      <Dash>
        <Views show="unread" />
        <DashRow height="chart" columns="1">
          <InboxCard items={null} now={0} />
        </DashRow>
      </Dash>
    </Page>
  );
}
