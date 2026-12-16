// What every workspace page can reach without props (docs/dev/workspace-ui.md): the typed API client, the query
// client, the system store, and the session the shell bootstrapped.
import type { Session } from '@pms/contracts/api';
import { signedInLayout } from '../routing/shell.tsx';

/**
 * Who a page's skeleton is drawn for while the session bootstrap is still running: nobody, with no capability, so no role's extras. The
 * skeleton is on the screen from the first paint of a visit, before the session has answered (routing/shell.tsx), and is drawn again,
 * with the role's parts, once it has. Nothing reads this but a skeleton, and nothing is written with it: the shell shows no page's
 * data, and a page with data is drawn only under the real session.
 */
const NOBODY: Session = {
  person: { id: '00000000-0000-4000-8000-000000000000', displayName: '', status: 'active' },
  via: 'google',
  roles: [],
  prefs: { firstRunSeen: true, guideSeen: {} },
  mode: 'normal',
  viewingAs: null,
  notice: null,
  stepUpUntil: null,
  idleLimitSeconds: 1800,
  absoluteExpiresAt: '2100-01-01T00:00:00.000Z',
  capabilities: [],
  banners: { actingFor: [], rolesPaused: false, hotfixes: [], guidesUpdated: [], pause: null },
};

const pending = new WeakMap<object, object>();

/** The context with nobody's session in it, when the bootstrap has not answered: one object for one context, so what depends on it is not redrawn. */
function withNobody<Context extends { session: Session }>(context: Context): Context {
  if ((context.session as Session | undefined) !== undefined) return context;
  let held = pending.get(context) as Context | undefined;
  if (held === undefined) {
    held = { ...context, session: NOBODY };
    pending.set(context, held);
  }
  return held;
}

/**
 * The signed-in layout's context: `api`, `queryClient`, `system` and `session`. For any component under the shell. Before the bootstrap has
 * answered, only a page's skeleton is under the shell, and its session is nobody's.
 */
export function useWorkspace() {
  return withNobody(signedInLayout.useRouteContext());
}
