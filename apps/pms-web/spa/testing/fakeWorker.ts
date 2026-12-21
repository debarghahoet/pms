// Test support: a stand-in Worker behind the real typed client and system store, so tests see the app's own error
// mapping (08 §2.6). It answers by method and path; anything else is the API's 404. Synthetic data only.
//
// An area's tests fake their own endpoints without editing this file (docs/dev/workspace-ui.md):
//   signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ items: [] })) })
// `on` takes the contract's endpoint, so the path, its `:params`, the query and the body are the contract's, and the
// answer is checked against the contract's response: a fixture that has drifted fails the test, by name.
import { PILOT_NOTIFY_ENDPOINTS, type Session, WS_ORG_ENDPOINTS, type WsOrgMe, type WsPerson } from '@pms/contracts/api';
import { onTestFinished } from 'vitest';
import type { z } from 'zod';
import { type CallableEndpoint, createApiClient, createSystemStore } from '../apiClient.ts';

/** A request as the fake saw it. `params` are the path's `:name` parts, for an answer registered with a pattern. */
export interface FakeRequest {
  url: string;
  init: RequestInit;
  body: unknown;
  params: Record<string, string>;
}

export type Answer = (request: FakeRequest) => Response | Promise<Response>;

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** 08 §7.2's error body. */
export const apiError = (code: string, status: number, details?: unknown): Response =>
  json({ error: { code, message: 'A message.', requestId: 'req-test', ...(details === undefined ? {} : { details }) } }, status);

export const noContent = (): Response => new Response(null, { status: 204 });

/** API-006's answer when the service is up. */
export const HEALTHY = { ok: true, db: true, quotaPct: 12, lastTickAt: null };

export const SESSION: Session = {
  person: { id: '2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10', displayName: 'Sample Person', status: 'active' },
  via: 'google',
  roles: [],
  prefs: { firstRunSeen: true, guideSeen: {} },
  mode: 'normal',
  notice: null,
  stepUpUntil: null,
  idleLimitSeconds: 1800,
  absoluteExpiresAt: '2027-01-12T11:45:12.345Z',
  capabilities: [],
  banners: { actingFor: [], rolesPaused: false, hotfixes: [], guidesUpdated: [], pause: null },
};

/** The answer for a request: the exact "METHOD /path" first, then the first pattern ("GET /api/v1/things/:id") that fits. */
function find(answers: Record<string, Answer>, method: string, path: string): { answer: Answer; params: Record<string, string> } | null {
  const exact = answers[`${method} ${path}`];
  if (exact) return { answer: exact, params: {} };
  for (const [key, answer] of Object.entries(answers)) {
    const [keyMethod, pattern] = key.split(' ');
    if (keyMethod !== method || !pattern?.includes(':')) continue;
    const names: string[] = [];
    const source = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, name: string) => {
      names.push(name);
      return '([^/]+)';
    });
    const found = new RegExp(`^${source}$`).exec(path);
    if (found) return { answer, params: Object.fromEntries(names.map((name, index) => [name, decodeURIComponent(found[index + 1] ?? '')])) };
  }
  return null;
}

/**
 * `answers` maps "METHOD /path" to a function, so each request gets a fresh Response; a path may name `:params`.
 * `calls` lists every request as "METHOD /path?query", in order.
 */
export function fakeWorker(answers: Record<string, Answer> = {}) {
  const calls: string[] = [];
  const requests: FakeRequest[] = [];
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? 'GET';
    calls.push(`${method} ${url}`);
    const found = find(answers, method, url.split('?')[0] ?? url);
    const request = { url, init, body: typeof init.body === 'string' ? JSON.parse(init.body) : null, params: found?.params ?? {} };
    requests.push(request);
    return found ? found.answer(request) : apiError('NOT_FOUND', 404);
  };
  const system = createSystemStore();
  const api = createApiClient({ fetch, report: system.report });
  return { api, system, calls, requests };
}

export type FakeWorker = ReturnType<typeof fakeWorker>;

/** A UUID for a fixture, the same for the same number: `fakeId(1)`, `fakeId(2)`. */
export const fakeId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A person as the workspace's lists name them (`WsPerson`), named by role: `wsPerson(3, 'Engineer C')`. */
export const wsPerson = (n: number, displayName: string, more: Partial<WsPerson> = {}): WsPerson => ({
  id: fakeId(n),
  displayName,
  designation: null,
  department: null,
  ...more,
});

/** API-340 for `SESSION`'s person: nobody above, nobody below, not an admin. A new organisation's first answer. */
export const ORG_ME: WsOrgMe = {
  me: { id: SESSION.person.id, displayName: SESSION.person.displayName, designation: null, department: null },
  manager: null,
  directReports: [],
  isAdmin: false,
  isManager: false,
};

type Part<E, K extends 'params' | 'query' | 'body'> = E extends { readonly [P in K]: infer S extends z.ZodType } ? z.output<S> : undefined;
type Reply<E extends CallableEndpoint> = E['response'] extends z.ZodType ? z.input<E['response']> : void;

/** A request to a contract endpoint, read with the endpoint's own schemas. */
export interface EndpointRequest<E extends CallableEndpoint> {
  params: Part<E, 'params'>;
  query: Part<E, 'query'>;
  body: Part<E, 'body'>;
  /** The request as sent, for a header such as `Idempotency-Key`. */
  sent: FakeRequest;
}

/** The fake's own complaints in this test: fixtures and requests that don't match their contract. */
function fault(endpoint: CallableEndpoint, what: string, error: z.ZodError): Response {
  const message = `${endpoint.id} ${endpoint.method} ${endpoint.path}: the fake's ${what} doesn't match the contract: ${error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ')}`;
  try {
    // fails the test by name: the page would only show its error state, which says nothing of why
    onTestFinished(() => {
      throw new Error(message);
    });
  } catch {
    // not inside a test: the 500 below is all there is
  }
  return apiError('FAKE_CONTRACT', 500, { message });
}

/**
 * An answer for one contract endpoint, to spread into `signedIn`'s or `fakeWorker`'s answers. `reply` gets the
 * path's params, the query and the body, each read with the endpoint's schema, and returns the response's data,
 * which is checked against the contract and sent as 200, or a Response for anything else: `apiError('FORBIDDEN', 403)`.
 * It runs on every request, so it can keep state and answer the next read with what a write changed.
 */
export function on<E extends CallableEndpoint>(
  endpoint: E,
  reply: (request: EndpointRequest<E>) => Reply<E> | Response | Promise<Reply<E> | Response>,
): Record<string, Answer> {
  const answer: Answer = async (sent) => {
    const params = endpoint.params?.safeParse(sent.params);
    if (params && !params.success) return fault(endpoint, 'request params', params.error);
    const query = endpoint.query?.safeParse(Object.fromEntries(new URLSearchParams(sent.url.split('?')[1] ?? '')));
    if (query && !query.success) return fault(endpoint, 'request query', query.error);
    const body = endpoint.body?.safeParse(sent.body);
    if (body && !body.success) return fault(endpoint, 'request body', body.error);
    const result = await reply({ params: params?.data, query: query?.data, body: body?.data, sent } as EndpointRequest<E>);
    if (result instanceof Response) return result;
    if (endpoint.response === 'no_content') return noContent();
    const checked = endpoint.response.safeParse(result);
    return checked.success ? json(result) : fault(endpoint, 'answer', checked.error);
  };
  return { [`${endpoint.method} ${endpoint.path}`]: answer };
}

/**
 * A Worker with a session, the health check up, and an empty workspace: nothing to do on My tasks (API-007), and
 * nobody around the person in the organisation (API-340), which Home, where `/` lands, reads.
 */
export function signedIn(session: Partial<Session> = {}, answers: Record<string, Answer> = {}) {
  return fakeWorker({
    'GET /api/v1/session': () => json({ ...SESSION, ...session }),
    'GET /healthz': () => json(HEALTHY),
    'GET /api/v1/me/tasks': () => json({ tasks: [] }),
    ...on(WS_ORG_ENDPOINTS['API-340'], () => ORG_ME),
    // the pilot's bell reads its count on every page; an empty inbox unless a test gives one
    ...on(PILOT_NOTIFY_ENDPOINTS['API-406'], () => ({ unread: 0 })),
    ...answers,
  });
}

/** A Worker without a session: API-005 answers 401, and the health check is up. */
export function signedOut(answers: Record<string, Answer> = {}) {
  return fakeWorker({
    'GET /api/v1/session': () => apiError('UNAUTHENTICATED', 401),
    'GET /healthz': () => json(HEALTHY),
    ...answers,
  });
}
