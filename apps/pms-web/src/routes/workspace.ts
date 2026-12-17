// The workspace's routes (API-200 to API-359; docs/dev/workspace.md): one generic adapter over the endpoint tables
// the workspace modules export. Each entry gets the API's §7.1 steps (the body limit, 120 a minute per session, the
// session with its 401, CSRF on POST), its params, query and body parsed with its contract's schemas, a context, and
// a JSON answer. The modules never see Hono, and nothing here touches D1 (handlers-no-db).
import { type ContentKeys, contentKeys, importKeks } from '@pms/platform/crypto/content';
import { AppError } from '@pms/platform/errors';
import { istDate } from '@pms/platform/time';
import { WORKSPACE_ENDPOINTS, type WsContext, type WsRoute } from '@pms/workspace';
import { type AppContext, type Bindings, bodyLimit, csrf, origin, principal, rateLimit, readJson, readQuery, requireSession, type RouteDef, sessionKey, setUiHintFor } from '../http';

/**
 * The content keys (08 §12.1), as app.ts keeps them for the check-in routes: imported on first use and kept for the
 * app's life. A failed import is not kept, so each request tries again. Only an endpoint declared with
 * `content: true` asks for them, so every other endpoint works before CONTENT_KEK_V1 is set.
 */
function keyCache(): (env: Partial<Bindings>) => Promise<ContentKeys> {
  let kept: Promise<ContentKeys> | undefined;
  return (env) => {
    if (kept === undefined) {
      const p = importKeks({ ...env }).then(contentKeys);
      kept = p;
      p.catch(() => {
        if (kept === p) kept = undefined;
      });
    }
    return kept;
  };
}

/** Path parameters against the contract. An id of the wrong shape names nothing, so it is 404 like an unknown id. */
function readParams(c: AppContext, route: WsRoute): unknown {
  const schema = route.contract.params;
  if (schema === undefined) return {};
  const parsed = schema.safeParse(c.req.param());
  if (!parsed.success) throw new AppError('NOT_FOUND', { reason: 'params_invalid' });
  return parsed.data;
}

async function context(c: AppContext, route: WsRoute, keys: (env: Partial<Bindings>) => Promise<ContentKeys>): Promise<WsContext> {
  const p = principal(c);
  const base: WsContext = {
    db: c.env.DB,
    now: c.var.now,
    today: istDate(c.var.now),
    budget: c.var.budget,
    actor: { personId: p.personId, isAdmin: p.roles.some((g) => g.role === 'hr_admin'), personRef: p.personRef },
    env: c.env as unknown as Readonly<Record<string, unknown>>,
    appOrigin: typeof c.env.APP_ORIGIN === 'string' ? c.env.APP_ORIGIN.replace(/\/+$/, '') : '',
    request: { ...(await origin(c)), sessionIdHash: p.sessionIdHash },
    // The principal is the viewed person's while an admin views as them (modules/access): `actor` above is theirs, and
    // this names the admin. Every write was already refused by the session step, except ending the viewing.
    ...(p.viewAs === undefined ? {} : { viewAs: p.viewAs }),
  };
  return route.content ? { ...base, keys: await keys(c.env) } : base;
}

/** Start (API-347) and end (API-348) a viewing as someone. */
const VIEWING_CHANGES: ReadonlySet<string> = new Set(['API-347', 'API-348']);

function served(route: WsRoute, keys: (env: Partial<Bindings>) => Promise<ContentKeys>): RouteDef {
  const { id, method, path, query, body } = route.contract;
  return {
    id,
    method,
    path,
    steps: [
      bodyLimit,
      rateLimit('RL_API', sessionKey),
      requireSession,
      csrf,
      async (c) => {
        const input = {
          params: readParams(c, route),
          query: query === undefined ? {} : readQuery(c, query),
          body: method === 'POST' && body !== undefined ? await readJson(c, body) : undefined,
        };
        const answer = (await route.handle(await context(c, route, keys), input)) as object;
        // starting or ending a viewing changes the bar the next page load draws: the page-shape hint follows it at once, not at the next session read
        if (VIEWING_CHANGES.has(id)) await setUiHintFor(c, principal(c).sessionIdHash);
        return c.json(answer);
      },
    ],
  };
}

/** A table of endpoints as registry routes, in its order, sharing one key cache. */
export function routesFor(table: readonly WsRoute[]): RouteDef[] {
  const keys = keyCache();
  return table.map((route) => served(route, keys));
}

/** Every workspace endpoint as a registry route, in the modules' order. Served in every build. */
export function workspaceRoutes(): RouteDef[] {
  return routesFor(WORKSPACE_ENDPOINTS);
}
