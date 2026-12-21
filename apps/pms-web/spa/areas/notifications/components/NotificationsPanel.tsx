// The popover the bell opens (P12; ui-standards 3.8a): the primary place to read notifications, at every width. Top to bottom: the title with "N unread",
// the shared list (switch and "Mark all read" on one row, five rows of list, the empty state in the list's box), then a foot with "See all" and, for an
// admin, "Run reminders now" (not in production) and a link to the Email settings. It is mounted only while open, so it reads the list as it opens (what the
// bell last counted shows at once; the list follows). It is part of the shell, so it takes its client and session from the shell (props), never the workspace.
import type { PilotNotificationList } from '@pms/contracts/api';
import { Link } from '@pms/ui';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import type { ApiClient } from '../../../apiClient.ts';
import { NOTIFICATIONS as COPY } from '../copy.ts';
import { type NotificationsShow, isUnread } from '../model.ts';
import { useMarkRead, useReadAll } from '../mutations.ts';
import styles from '../notifications.module.css';
import { notificationsQuery } from '../queries.ts';
import { NotificationsList } from './NotificationsList.tsx';
import { RunReminders } from './RunReminders.tsx';

export interface NotificationsPanelProps {
  api: ApiClient;
  queryClient: QueryClient;
  /** The unread count the bell last read: shown in the header until the list answers. */
  unread: number | null;
  admin: boolean;
  /** An admin viewing as someone: nothing is written. */
  viewOnly: boolean;
  /** Closes the popover. */
  close: () => void;
}

const countOf = (data: PilotNotificationList | undefined, bell: number | null): number | null => data?.unread ?? bell;

export function NotificationsPanel({ api, queryClient, unread, admin, viewOnly, close }: NotificationsPanelProps): ReactNode {
  const env = { api, queryClient };
  const list = useQuery({ ...notificationsQuery(api), refetchOnMount: 'always' });
  const [show, setShow] = useState<NotificationsShow>('unread');
  const [now] = useState(Date.now);
  const readAll = useReadAll(env);
  const markRead = useMarkRead(env);
  const count = countOf(list.data, unread);
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>{COPY.panel.name}</h2>
        <p className={styles.panelCount}>{count === null ? null : COPY.panel.unread(count)}</p>
      </div>
      <NotificationsList
        variant="popover"
        show={show}
        onShowChange={setShow}
        items={list.data?.items ?? null}
        failed={list.isError && list.data === undefined}
        now={now}
        onOpen={(item) => {
          if (!viewOnly && isUnread(item)) markRead(item.id);
          close();
        }}
        onMarkAll={() => readAll.mutate()}
        marking={readAll.isPending}
        viewOnly={viewOnly}
      />
      <div className={styles.panelFoot}>
        {admin && import.meta.env.MODE !== 'production' ? <RunReminders env={env} /> : null}
        <div className={styles.footLinks}>
          {admin ? (
            <Link variant="standalone" href="/notifications#email-settings" onPress={close}>
              {COPY.panel.emailSettings}
            </Link>
          ) : null}
          <Link variant="standalone" goTo href="/notifications" onPress={close}>
            {COPY.panel.seeAll}
          </Link>
        </div>
      </div>
    </div>
  );
}
