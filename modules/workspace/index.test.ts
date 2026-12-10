// The workspace's endpoint tables as a whole (docs/dev/workspace.md): what the adapter serves is exactly what the
// contracts declare, each module inside its own id range and path root, so two modules can't claim the same route.
import { describe, expect, it } from 'vitest';
import {
  API_ENDPOINTS,
  WS_FEEDBACK_ENDPOINTS,
  WS_HOME_ENDPOINTS,
  WS_INSIGHTS_ENDPOINTS,
  WS_MEETINGS_ENDPOINTS,
  WS_OKR_ENDPOINTS,
  WS_ORG_ENDPOINTS,
  WS_PEOPLE_ENDPOINTS,
  WS_REVIEWS_ENDPOINTS,
  WS_TARGETS_ENDPOINTS,
  WS_TEAM_ENDPOINTS,
  type WsEndpoint,
} from '@pms/contracts/api';
import { orgEndpoints } from './core/orgEndpoints.ts';
import type { WsRoute } from './core/index.ts';
import { feedbackEndpoints } from './feedback/endpoints.ts';
import { homeEndpoints } from './home/endpoints.ts';
import { insightsEndpoints } from './insights/endpoints.ts';
import { WORKSPACE_ENDPOINTS } from './index.ts';
import { meetingsEndpoints } from './meetings/endpoints.ts';
import { okrEndpoints } from './okr/endpoints.ts';
import { peopleEndpoints } from './people/endpoints.ts';
import { reviewsEndpoints } from './reviews/endpoints.ts';
import { targetsEndpoints } from './targets/endpoints.ts';
import { teamEndpoints } from './team/endpoints.ts';

interface Module {
  readonly name: string;
  readonly contracts: Readonly<Record<string, WsEndpoint>>;
  readonly served: readonly WsRoute[];
  readonly from: number;
  readonly to: number;
  readonly root: RegExp;
}

const MODULES: readonly Module[] = [
  { name: 'okr', contracts: WS_OKR_ENDPOINTS, served: okrEndpoints, from: 200, to: 219, root: /^\/api\/v1\/goals(\/|$)/ },
  { name: 'targets', contracts: WS_TARGETS_ENDPOINTS, served: targetsEndpoints, from: 220, to: 239, root: /^\/api\/v1\/targets(\/|$)/ },
  { name: 'meetings', contracts: WS_MEETINGS_ENDPOINTS, served: meetingsEndpoints, from: 240, to: 259, root: /^\/api\/v1\/one-on-ones(\/|$)/ },
  { name: 'feedback', contracts: WS_FEEDBACK_ENDPOINTS, served: feedbackEndpoints, from: 260, to: 279, root: /^\/api\/v1\/feedback(\/|$)/ },
  { name: 'reviews', contracts: WS_REVIEWS_ENDPOINTS, served: reviewsEndpoints, from: 280, to: 299, root: /^\/api\/v1\/reviews(\/|$)/ },
  { name: 'people', contracts: WS_PEOPLE_ENDPOINTS, served: peopleEndpoints, from: 300, to: 329, root: /^\/api\/v1\/people(\/|$)/ },
  { name: 'home', contracts: WS_HOME_ENDPOINTS, served: homeEndpoints, from: 330, to: 339, root: /^\/api\/v1\/home(\/|$)/ },
  { name: 'insights', contracts: WS_INSIGHTS_ENDPOINTS, served: insightsEndpoints, from: 350, to: 359, root: /^\/api\/v1\/insights(\/|$)/ },
  { name: 'team', contracts: WS_TEAM_ENDPOINTS, served: teamEndpoints, from: 360, to: 369, root: /^\/api\/v1\/team(\/|$)/ },
  { name: 'org', contracts: WS_ORG_ENDPOINTS, served: orgEndpoints, from: 340, to: 349, root: /^\/api\/v1\/org\// },
];

describe.each(MODULES)('the $name module', ({ contracts, served, from, to, root }) => {
  it('keeps its ids in its range and its paths under its root, with GET and POST only', () => {
    for (const [key, e] of Object.entries(contracts)) {
      expect(e.id, key).toBe(key);
      const n = Number(key.slice(4));
      expect(n >= from && n <= to, `${key} is outside API-${from} to API-${to}`).toBe(true);
      expect(e.path, key).toMatch(root);
      expect(['GET', 'POST'], key).toContain(e.method);
      expect(typeof e.response, key).toBe('object');
    }
  });

  it('serves each of its contract entries once, and nothing else', () => {
    const all: Readonly<Record<string, unknown>> = API_ENDPOINTS;
    expect(served.map((r) => r.contract.id).sort()).toEqual(Object.keys(contracts).sort());
    for (const r of served) expect(r.contract, r.contract.id).toBe(all[r.contract.id]);
  });
});

/**
 * API-345 to API-348 are kept, inside the org range and under the org root, for two tables that live outside the
 * core: preferences (`ws-prefs.ts`, `modules/workspace/prefs`) and admin view-as (`ws-viewas.ts`,
 * `modules/workspace/viewas`). The tests below hold before those tables are wired and after.
 */
const RESERVED = [
  { name: 'preferences', ids: ['API-345', 'API-346'], root: /^\/api\/v1\/org\/prefs(\/|$)/ },
  { name: 'view-as', ids: ['API-347', 'API-348'], root: /^\/api\/v1\/org\/view-as(\/|$)/ },
] as const;
const RESERVED_IDS: readonly string[] = RESERVED.flatMap((r) => [...r.ids]);

describe('the ids kept under /api/v1/org for preferences and view-as', () => {
  it('are not used by the org table itself, nor is either root', () => {
    for (const [key, e] of Object.entries(WS_ORG_ENDPOINTS)) {
      expect(RESERVED_IDS, key).not.toContain(key);
      for (const r of RESERVED) expect(e.path, key).not.toMatch(r.root);
    }
  });

  it.each(RESERVED)('$name: its ids sit under its root and nothing else does, and each declared one is served once', ({ ids, root }) => {
    const all: Readonly<Record<string, { readonly method: string; readonly path: string }>> = API_ENDPOINTS;
    for (const [key, e] of Object.entries(all)) {
      const mine = (ids as readonly string[]).includes(key);
      expect(root.test(e.path), `${key} ${e.path}`).toBe(mine);
      if (!mine) continue;
      expect(['GET', 'POST'], key).toContain(e.method);
      expect(WORKSPACE_ENDPOINTS.filter((r) => r.contract === e), key).toHaveLength(1);
    }
    for (const r of WORKSPACE_ENDPOINTS) if ((ids as readonly string[]).includes(r.contract.id)) expect(r.contract, r.contract.id).toBe(all[r.contract.id]);
  });
});

describe('the workspace as the adapter serves it', () => {
  it('holds every module table and the reserved ones, with one handler per method and path', () => {
    const reserved = WORKSPACE_ENDPOINTS.filter((r) => RESERVED_IDS.includes(r.contract.id));
    expect(WORKSPACE_ENDPOINTS).toHaveLength(MODULES.reduce((n, m) => n + m.served.length, 0) + reserved.length);
    const routes = WORKSPACE_ENDPOINTS.map((r) => `${r.contract.method} ${r.contract.path.replace(/:[A-Za-z]+/g, ':x')}`);
    expect(new Set(routes).size).toBe(routes.length);
    expect(new Set(WORKSPACE_ENDPOINTS.map((r) => r.contract.id)).size).toBe(WORKSPACE_ENDPOINTS.length);
  });
});
