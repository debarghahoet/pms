// The pilot's bell in the top bar (P12; ui-standards 3.9): the kit's ShellBell with the unread count (API-406). The count is read when the shell mounts, again
// on every route change, and again after any pilot write (its key starts with 'pilot', so a write's invalidation reads it). A count that could not be read
// is no badge, never a wrong number. In the product's other build there is no bell: the shell is given none.
import { ShellBell } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef } from 'react';
import type { ApiClient } from '../apiClient.ts';
import { NOTIFICATIONS } from '../areas/notifications/copy.ts';
import { unreadQuery } from '../areas/notifications/queries.ts';

export function PilotBell({ api, pathname }: { api: ApiClient; pathname: string }): ReactNode {
  const { data, refetch } = useQuery(unreadQuery(api));
  const seen = useRef(pathname);
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    void refetch();
  }, [pathname, refetch]);
  const unread = data ?? null;
  return <ShellBell href="/notifications" label={NOTIFICATIONS.bell.name(unread)} tooltip={NOTIFICATIONS.bell.tooltip} count={unread} />;
}
