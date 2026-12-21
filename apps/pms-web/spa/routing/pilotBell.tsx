// The pilot's bell (P12; ui-standards 3.8a and 3.9): the notifications popover, opened from the sidebar's Notifications item from 1024 px and from the
// top bar's bell below it. The count behind the dot is read when the shell mounts, again on every route change, and again after any pilot write (its key
// starts with 'pilot', so a write's invalidation reads it). A count that could not be read is no dot, never a wrong one. In the product's other build
// there is no bell. This file is part of the shell, so it takes the client and the session from the shell and reads nothing from the workspace.
import type { Session } from '@pms/contracts/api';
import { type RoleNavItem, type RoleNavItemView, NavBellItem, ShellBell } from '@pms/ui';
import { type QueryClient, useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef } from 'react';
import type { ApiClient } from '../apiClient.ts';
import { NotificationsPanel } from '../areas/notifications/components/NotificationsPanel.tsx';
import { NOTIFICATIONS } from '../areas/notifications/copy.ts';
import { unreadQuery } from '../areas/notifications/queries.ts';
import { isViewingAs } from '../shared/viewAs/session.ts';

/** The navigation item the bell is: the pilot's Notifications item (nav.ts). */
export const BELL_ITEM_ID = 'notifications';

/** What both bells need: the shell's own client, query client and session (none while it loads), and the unread count. */
export interface PilotBellEnv {
  api: ApiClient;
  queryClient: QueryClient;
  session: Session | undefined;
  /** The unread count, or null while it is not known. */
  unread: number | null;
}

/** The unread count: read with the shell, again on every route change. Null while unknown or when there is no bell (`enabled` false). */
export function usePilotUnread(api: ApiClient, pathname: string, enabled: boolean): number | null {
  const { data, refetch } = useQuery({ ...unreadQuery(api), enabled });
  const seen = useRef(pathname);
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    if (enabled) void refetch();
  }, [pathname, refetch, enabled]);
  return enabled ? (data ?? null) : null;
}

/** The popover's content for this person, or nothing while the session loads (the bell is there, in its box, and the panel has nothing to read yet). */
function panel({ api, queryClient, session, unread }: PilotBellEnv, close: () => void): ReactNode {
  if (session === undefined) return null;
  return <NotificationsPanel api={api} queryClient={queryClient} unread={unread} admin={session.capabilities.includes('workspace.admin')} viewOnly={isViewingAs(session)} close={close} />;
}

/** The phone's bell, at the top bar's end. */
export function PilotBell(env: PilotBellEnv): ReactNode {
  return (
    <ShellBell label={NOTIFICATIONS.bell.name(env.unread)} tooltip={NOTIFICATIONS.bell.tooltip} unread={(env.unread ?? 0) > 0} panelLabel={NOTIFICATIONS.panel.name}>
      {(close) => panel(env, close)}
    </ShellBell>
  );
}

/**
 * RoleNav's `renderItem` for the pilot: the Notifications item is the bell (a button that opens the popover) in the sidebar and the pill; in the narrow
 * screen's menu panel it stays the plain link to the page.
 */
export function pilotNavItem(env: PilotBellEnv): (item: RoleNavItem, view: RoleNavItemView) => ReactNode {
  return (item, view) =>
    item.id !== BELL_ITEM_ID || view.panel ? null : (
      <NavBellItem label={item.label} name={NOTIFICATIONS.bell.name(env.unread)} unread={(env.unread ?? 0) > 0} panelLabel={NOTIFICATIONS.panel.name} current={view.current}>
        {(close) => panel(env, close)}
      </NavBellItem>
    );
}
