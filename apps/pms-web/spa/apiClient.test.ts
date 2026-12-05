// @vitest-environment happy-dom
import { API_ENDPOINTS, type Session } from '@pms/contracts/api';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ApiError,
  INITIAL_SYSTEM_STATE,
  createApiClient,
  createSystemStore,
  newIdempotencyKey,
  reduceMode,
  reduceSystem,
  type ApiOutcome,
  type CallableEndpoint,
  type SystemState,
} from './apiClient.ts';

const PERSON = '2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10';
const KEY = '9b2e4c1a-3d5f-4a6b-8c7d-1e2f3a4b5c6d';

const session: Session = {
  person: { id: PERSON, displayName: 'Sample Person', status: 'active' },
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

/** An unaudited versioned write, shaped like a draft save (08 §7.1). */
const draftSave = {
  id: 'API-015',
  method: 'PUT',
  path: '/api/v1/drafts/:id',
  params: z.strictObject({ id: z.uuid() }),
  body: z.strictObject({ text: z.string() }),
  response: z.strictObject({ saved: z.boolean() }),
  ifMatch: 'required',
} as const satisfies CallableEndpoint;

/** An audited PUT that creates its resource, then sends its version (API-165's shape). */
const createThenUpdate = {
  id: 'API-901',
  method: 'PUT',
  path: '/api/v1/things/:id',
  params: z.strictObject({ id: z.uuid() }),
  body: z.strictObject({ name: z.string() }),
  response: 'no_content',
  ifMatch: 'after_creation',
} as const satisfies CallableEndpoint;

/** A read with a query, for the query string. */
const search = {
  id: 'API-900',
  method: 'GET',
  path: '/api/v1/search',
  query: z.strictObject({ q: z.string(), limit: z.int().optional() }),
  response: z.strictObject({ items: z.array(z.string()) }),
} as const satisfies CallableEndpoint;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
const envelope = (code: string, status: number, extra: Record<string, unknown> = {}) =>
  json({ error: { code, message: 'A message.', requestId: 'req-1', ...extra } }, status);
const html = (status: number) => new Response('<html>error</html>', { status, headers: { 'Content-Type': 'text/html' } });

function setup(...responses: Array<Response | Error>) {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  for (const r of responses) fetch.mockImplementationOnce(() => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r)));
  const outcomes: ApiOutcome[] = [];
  const client = createApiClient({ fetch, report: (o) => outcomes.push(o) });
  const sent = (i = 0) => {
    const [url, init] = fetch.mock.calls[i]!;
    return { url, init, headers: new Headers(init.headers) };
  };
  return { client, fetch, outcomes, sent };
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('apiClient: requests (08 §7.1)', () => {
  it('reads the session bootstrap from this origin, with the CSRF header and no write headers', async () => {
    const { client, sent } = setup(json(session, 200, { 'X-Request-Id': 'req-7' }));
    const response = await client.request(API_ENDPOINTS['API-005']);
    expect(response).toEqual({ data: session, version: null, replayed: false, requestId: 'req-7' });
    const { url, init, headers } = sent();
    expect(url).toBe('/api/v1/session');
    expect(init).toMatchObject({ method: 'GET', credentials: 'same-origin', mode: 'same-origin', body: null });
    expect(headers.get('X-PMS-Request')).toBe('1');
    expect(headers.get('Idempotency-Key')).toBeNull();
    expect(headers.get('If-Match')).toBeNull();
  });

  it('sends an audited write with its idempotency key, path params and a JSON body checked against its schema', async () => {
    const { client, sent } = setup(new Response(null, { status: 204 }));
    const response = await client.request(API_ENDPOINTS['API-076'], {
      params: { id: PERSON },
      body: { reasonCode: 'left_the_company' },
      idempotencyKey: KEY,
    });
    expect(response.data).toBeUndefined();
    const { url, init, headers } = sent();
    expect(url).toBe(`/api/v1/people/${PERSON}/kill-switch`);
    expect(init.method).toBe('POST');
    expect(headers.get('Idempotency-Key')).toBe(KEY);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({ reasonCode: 'left_the_company' });
  });

  it('sends If-Match with the quoted version, and reads the next version and a replay from the answer', async () => {
    const { client, sent } = setup(json({ saved: true }, 200, { ETag: '"8"', 'Idempotency-Replayed': 'true' }));
    const response = await client.request(draftSave, { params: { id: PERSON }, body: { text: 'Draft' }, ifMatch: 7 });
    expect(sent().headers.get('If-Match')).toBe('"7"');
    expect(sent().headers.get('Idempotency-Key')).toBeNull(); // a draft save writes no audit row
    expect(response).toMatchObject({ data: { saved: true }, version: 8, replayed: true });
  });

  it('sends no If-Match on the PUT that creates its resource, and the version on the next (after_creation)', async () => {
    const { client, sent } = setup(new Response(null, { status: 204, headers: { ETag: '"1"' } }), new Response(null, { status: 204 }));
    const first = await client.request(createThenUpdate, { params: { id: PERSON }, body: { name: 'A' }, idempotencyKey: KEY });
    expect(sent().headers.get('If-Match')).toBeNull();
    expect(first.version).toBe(1);
    await client.request(createThenUpdate, { params: { id: PERSON }, body: { name: 'B' }, idempotencyKey: KEY, ifMatch: 1 });
    expect(sent(1).headers.get('If-Match')).toBe('"1"');
  });

  it('reads no version from an ETag that is not the contract\'s quoted number', async () => {
    for (const etag of ['W/"3"', '"0"', '"x"', '3']) {
      const { client } = setup(json({ saved: true }, 200, { ETag: etag }));
      expect((await client.request(draftSave, { params: { id: PERSON }, body: { text: 'x' }, ifMatch: 2 })).version).toBeNull();
    }
  });

  it('builds the query string from the endpoint query schema', async () => {
    const { client, sent } = setup(json({ items: [] }));
    await client.request(search, { query: { q: 'a b' } });
    expect(sent().url).toBe('/api/v1/search?q=a+b');
  });

  it('refuses params or a body its schema refuses, before anything is sent', async () => {
    const { client, fetch } = setup();
    await expect(client.request(draftSave, { params: { id: 'not-a-uuid' }, body: { text: 'x' }, ifMatch: 7 })).rejects.toThrow();
    await expect(client.request(draftSave, { params: { id: PERSON }, body: { text: 1 } as never, ifMatch: 7 })).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('calls only this origin: a path that is not the API, the auth routes or the health check is refused', async () => {
    const { client, fetch } = setup();
    for (const path of ['//elsewhere.example/api/v1/x', 'https://elsewhere.example/api/v1/x', '/assets/x.js']) {
      await expect(client.request({ ...search, path }, { query: { q: 'x' } })).rejects.toThrow(TypeError);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('makes a new UUIDv4 idempotency key per action', () => {
    const [a, b] = [newIdempotencyKey(), newIdempotencyKey()];
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });

  it('types each call from its endpoint', () => {
    const { client } = setup();
    // Checked by the type checker only: never called.
    const calls = () => [
      // @ts-expect-error an audited write needs the action's idempotency key
      client.request(API_ENDPOINTS['API-003']),
      // @ts-expect-error a read sends no idempotency key
      client.request(API_ENDPOINTS['API-005'], { idempotencyKey: KEY }),
      // @ts-expect-error params come from the endpoint's schema
      client.request(API_ENDPOINTS['API-076'], { params: { person: PERSON }, body: { reasonCode: 'x_y' }, idempotencyKey: KEY }),
      // @ts-expect-error sign-in is a browser navigation, not a call
      client.request(API_ENDPOINTS['API-001']),
      // @ts-expect-error a write marked `required` sends the version it was based on
      client.request(draftSave, { params: { id: PERSON }, body: { text: 'x' } }),
      // @ts-expect-error the version is a number, as RecordView.version is
      client.request(draftSave, { params: { id: PERSON }, body: { text: 'x' }, ifMatch: '7' }),
      // @ts-expect-error only a write marked in the contract sends If-Match
      client.request(API_ENDPOINTS['API-003'], { idempotencyKey: KEY, ifMatch: 1 }),
    ];
    expect(calls).toBeTypeOf('function');
  });
});

describe('apiClient: answers and failures (08 §2.6, §7.2)', () => {
  it('reports a 2xx body its schema refuses as a contract error, not as a system failure', async () => {
    const { client, outcomes } = setup(json({ person: null }));
    const error = await failure(client.request(API_ENDPOINTS['API-005']));
    expect(error).toMatchObject({ kind: 'contract', code: 'CONTRACT', status: 200 });
    expect(outcomes).toEqual([{ answered: true, ok: true, write: false, failure: null }]);
  });

  it("hands an error envelope's code, message, details and request id to the caller", async () => {
    const { client, outcomes } = setup(envelope('CONFLICT_STALE', 409, { details: { version: 9 } }));
    const error = await failure(client.request(draftSave, { params: { id: PERSON }, body: { text: 'x' }, ifMatch: 7 }));
    expect(error).toMatchObject({
      kind: 'rejected', code: 'CONFLICT_STALE', status: 409, details: { version: 9 }, apiMessage: 'A message.', requestId: 'req-1',
    });
    expect(outcomes).toEqual([{ answered: true, ok: false, write: true, failure: null }]);
  });

  it('reads the fallback envelope with a code only', async () => {
    const { client } = setup(json({ error: { code: 'NOT_FOUND' } }, 404));
    expect(await failure(client.request(API_ENDPOINTS['API-005']))).toMatchObject({ kind: 'rejected', code: 'NOT_FOUND' });
  });

  it.each([
    ['UNAUTHENTICATED', 401, 'unauthenticated'],
    ['SESSION_ENDED', 401, 'session-ended'],
    ['STEP_UP_REQUIRED', 401, 'step-up'],
    ['QUOTA_EXHAUSTED', 503, 'paused'],
    ['READ_ONLY_MODE', 503, 'read-only'],
    ['MAINTENANCE', 503, 'maintenance'],
  ] as const)('reports %s as the system failure "%s"', async (code, status, kind) => {
    const { client, outcomes } = setup(envelope(code, status));
    expect(await failure(client.request(API_ENDPOINTS['API-005']))).toMatchObject({ kind, code, status });
    expect(outcomes).toEqual([{ answered: true, ok: false, write: false, failure: kind }]);
  });

  it.each([
    ['RATE_LIMITED', 429],
    ['QUOTA_BULK_REFUSED', 503],
    ['A_CODE_FROM_A_NEWER_SERVER', 503],
  ])("leaves %s %i to the caller: it isn't a pause", async (code, status) => {
    const { client, outcomes } = setup(envelope(code, status));
    expect(await failure(client.request(API_ENDPOINTS['API-005']))).toMatchObject({ kind: 'rejected', code });
    expect(outcomes[0]?.failure).toBeNull();
  });

  it.each([
    [html(429), 'paused'],
    [html(503), 'paused'],
    [html(502), 'unreachable'],
    [html(500), 'unreachable'],
    [json({ unexpected: true }, 500), 'unreachable'],
  ] as const)('reads an error that is not the API envelope (%#) as %s', async (response, kind) => {
    const { client, outcomes } = setup(response);
    expect(await failure(client.request(API_ENDPOINTS['API-005']))).toMatchObject({ kind, code: 'NO_ENVELOPE' });
    expect(outcomes).toEqual([{ answered: false, ok: false, write: false, failure: kind }]);
  });

  it('reads no answer at all as unreachable', async () => {
    const { client, outcomes } = setup(new TypeError('Failed to fetch'));
    expect(await failure(client.request(API_ENDPOINTS['API-005']))).toMatchObject({ kind: 'unreachable', code: 'NETWORK', status: null });
    expect(outcomes).toEqual([{ answered: false, ok: false, write: false, failure: 'unreachable' }]);
  });

  it('passes a cancellation through untouched and reports nothing', async () => {
    const controller = new AbortController();
    controller.abort();
    const { client, outcomes } = setup(new DOMException('The operation was aborted.', 'AbortError'));
    await expect(client.request(API_ENDPOINTS['API-005'], { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(outcomes).toEqual([]);
  });

  it('never retries, and never navigates: a 401 is only reported', async () => {
    const before = window.location.href;
    const { client, fetch } = setup(envelope('SESSION_ENDED', 401), new TypeError('Failed to fetch'), html(503));
    for (let i = 0; i < 3; i++) await client.request(API_ENDPOINTS['API-005']).catch(() => {});
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(window.location.href).toBe(before);
  });
});

describe('system store (08 §2.6, D84, D97)', () => {
  const failed = (failure: ApiOutcome['failure'], answered = failure !== 'unreachable'): ApiOutcome => ({ answered, ok: false, write: false, failure });
  const answered = (ok: boolean, write: boolean): ApiOutcome => ({ answered: true, ok, write, failure: null });
  const run = (...outcomes: ApiOutcome[]): SystemState => outcomes.reduce(reduceSystem, INITIAL_SYSTEM_STATE);

  it('turns each 401 into the next step of the session flow, and only that flow clears it', () => {
    expect(run(failed('unauthenticated')).session).toBe('sign-in');
    expect(run(failed('session-ended')).session).toBe('sign-in-again');
    expect(run(failed('step-up')).session).toBe('step-up');
    expect(run(failed('session-ended'), answered(true, true)).session).toBe('sign-in-again');
  });

  it('shows one notice by priority: paused, then read-only, then network (11 §11.7)', () => {
    expect(run(failed('unreachable')).notice).toBe('network');
    expect(run(failed('unreachable'), failed('read-only')).notice).toBe('read-only');
    expect(run(failed('read-only'), failed('unreachable')).notice).toBe('read-only');
    expect(run(failed('read-only'), failed('paused', false)).notice).toBe('paused');
    expect(run(failed('paused', false), failed('unreachable')).notice).toBe('paused');
  });

  it("ends a notice when its condition ends: any API answer ends paused and network; only a write that succeeds ends read-only", () => {
    expect(run(failed('paused', false), answered(false, false)).notice).toBeNull();
    expect(run(failed('unreachable'), answered(true, false)).notice).toBeNull();
    expect(run(failed('read-only'), answered(true, false)).notice).toBe('read-only');
    expect(run(failed('read-only'), answered(false, true)).notice).toBe('read-only');
    expect(run(failed('read-only'), answered(true, true)).notice).toBeNull();
    // a JSON answer with the quota code is a pause, though the API answered
    expect(run(failed('read-only'), failed('paused')).notice).toBe('paused');
  });

  it('replaces the page in maintenance until the API answers normally', () => {
    expect(run(failed('maintenance')).maintenance).toBe(true);
    expect(run(failed('maintenance'), answered(false, false)).maintenance).toBe(false);
    expect(run(failed('maintenance'), failed('unreachable')).maintenance).toBe(true);
  });

  it("shows the session's global mode at load: read-only in the bar, locked as the full-page notice (AZ-21)", () => {
    expect(reduceMode(INITIAL_SYSTEM_STATE, 'read_only').notice).toBe('read-only');
    expect(reduceMode(INITIAL_SYSTEM_STATE, 'locked').maintenance).toBe(true);
    expect(reduceMode(INITIAL_SYSTEM_STATE, 'normal')).toBe(INITIAL_SYSTEM_STATE);
    // a pause outranks read-only, and normal ends read-only only
    expect(reduceMode(run(failed('paused', false)), 'read_only').notice).toBe('paused');
    expect(reduceMode(run(failed('read-only')), 'normal').notice).toBeNull();
    expect(reduceMode(run(failed('unreachable')), 'normal').notice).toBe('network');
  });

  it('lets the session flow clear its own step, and only that', () => {
    const store = createSystemStore();
    store.report(failed('session-ended'));
    store.report(failed('unreachable'));
    store.clearSession();
    expect(store.getSnapshot()).toEqual({ ...INITIAL_SYSTEM_STATE, notice: 'network' });
    const settled = store.getSnapshot();
    store.clearSession();
    expect(store.getSnapshot()).toBe(settled);
  });

  it('notifies subscribers only when the state changes, so the snapshot is stable for useSyncExternalStore', () => {
    const store = createSystemStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const first = store.getSnapshot();
    store.report(answered(true, false));
    expect(store.getSnapshot()).toBe(first);
    expect(listener).not.toHaveBeenCalled();
    store.report(failed('unreachable'));
    expect(store.getSnapshot()).toEqual({ ...INITIAL_SYSTEM_STATE, notice: 'network' });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.report(failed('paused', false));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
