// What every workspace page can reach without props (docs/dev/workspace-ui.md): the typed API client, the query
// client, the system store, and the session the shell bootstrapped.
import { signedInLayout } from '../routing/shell.tsx';

/** The signed-in layout's context: `api`, `queryClient`, `system` and `session`. For any component under the shell. */
export function useWorkspace() {
  return signedInLayout.useRouteContext();
}
