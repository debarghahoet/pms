// What every workspace page can reach without props (docs/dev/workspace-ui.md): the typed API client, the query
// client, the system store, and the session the shell bootstrapped.
import type { Session } from '@pms/contracts/api';
import { useMemo } from 'react';
import { hintedSession } from '../routing/pageHint.ts';
import { useCachedSession } from '../routing/session.ts';
import { signedInLayout } from '../routing/shell.tsx';

/**
 * The signed-in layout's context: `api`, `queryClient`, `system` and `session`. For any component under the shell. While the route is still
 * loading, only a page's skeleton is under the shell: its session is the bootstrap's answer once that is in, and nobody's before.
 */
export function useWorkspace() {
  const context = signedInLayout.useRouteContext();
  const bootstrapped = useCachedSession(context.queryClient);
  return useMemo(
    () => ((context.session as Session | undefined) === undefined ? { ...context, session: bootstrapped ?? hintedSession() } : context),
    [context, bootstrapped],
  );
}
