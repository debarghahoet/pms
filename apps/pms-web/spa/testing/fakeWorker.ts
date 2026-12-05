// Test support: a stand-in Worker behind the real typed client and system store, so tests see the app's own error
// mapping (08 §2.6). It answers by method and path; anything else is the API's 404. Synthetic data only.
import type { Session } from '@pms/contracts/api';
import { createApiClient, createSystemStore } from '../apiClient.ts';

export type Answer = (request: { url: string; init: RequestInit; body: unknown }) => Response | Promise<Response>;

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

/**
 * `answers` maps "METHOD /path" to a function, so each request gets a fresh Response. `calls` lists every request as
 * "METHOD /path?query", in order.
 */
export function fakeWorker(answers: Record<string, Answer> = {}) {
  const calls: string[] = [];
  const requests: Array<{ url: string; init: RequestInit; body: unknown }> = [];
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? 'GET';
    calls.push(`${method} ${url}`);
    const request = { url, init, body: typeof init.body === 'string' ? JSON.parse(init.body) : null };
    requests.push(request);
    const answer = answers[`${method} ${url.split('?')[0]}`];
    return answer ? answer(request) : apiError('NOT_FOUND', 404);
  };
  const system = createSystemStore();
  const api = createApiClient({ fetch, report: system.report });
  return { api, system, calls, requests };
}

export type FakeWorker = ReturnType<typeof fakeWorker>;

/** A Worker with a session, the health check up, and nothing to do: My tasks (API-007), where sign-in lands, is empty. */
export function signedIn(session: Partial<Session> = {}, answers: Record<string, Answer> = {}) {
  return fakeWorker({
    'GET /api/v1/session': () => json({ ...SESSION, ...session }),
    'GET /healthz': () => json(HEALTHY),
    'GET /api/v1/me/tasks': () => json({ tasks: [] }),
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
