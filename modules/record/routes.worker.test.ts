// The check-in routes over HTTP (08 §7.1, §7.3), on the seed: what the sub-app adds to the service, which
// checkin.worker.test.ts covers. A test header stands in for the mount's session step.
import {
  ActionItem,
  DraftSaved,
  ETAG_HEADER,
  EntityTag,
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENCY_REPLAYED_HEADER,
  IF_MATCH_HEADER,
  RecordFull,
  RecordMetadata,
  RecordVersion,
} from '@pms/contracts/api';
import { AppError, toAppError, toErrorBody } from '@pms/platform/errors';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { seedTestDatabase } from '../../db/seed/testkit.ts';
import { checkinRoutes } from './routes.ts';
import { answers, assignmentFor, context, key, one, person } from './test/kit.ts';

/** The employee number the request runs as. Without it, the context refuses as the session step would. */
const AS = 'X-Test-Person';

const app = checkinRoutes({
  context: async (c) => {
    const who = c.req.header(AS);
    if (who === undefined) throw new AppError('UNAUTHENTICATED', { reason: 'test_no_session' });
    return context(await person(who));
  },
  steps: (route) => [
    async (c, next) => {
      c.header('X-Test-Route', `${route.id} ${route.method} ${route.path}`);
      await next();
    },
  ],
  onError: (err, c) => {
    const e = toAppError(err);
    return c.json(toErrorBody(e, 'test'), e.status as 400);
  },
  itemAuditAction: 'checkin.amend', // until the allow-list has 'action_item.status'
});

interface Call {
  readonly as?: string;
  readonly body?: unknown;
  readonly key?: string;
  readonly ifMatch?: string | number;
  readonly contentType?: string;
}

function call(method: string, path: string, o: Call = {}): Promise<Response> {
  const headers = new Headers();
  if (o.as !== undefined) headers.set(AS, o.as);
  if (o.body !== undefined) headers.set('content-type', o.contentType ?? 'application/json');
  if (o.key !== undefined) headers.set(IDEMPOTENCY_KEY_HEADER, o.key);
  if (o.ifMatch !== undefined) headers.set(IF_MATCH_HEADER, typeof o.ifMatch === 'number' ? EntityTag.encode(o.ifMatch) : o.ifMatch);
  const body = o.body === undefined ? null : typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
  return Promise.resolve(app.request(path, { method, headers, body }));
}

async function error(res: Response): Promise<{ status: number; code: string; details?: unknown }> {
  const { error: e } = await res.json<{ error: { code: string; details?: unknown } }>();
  return { status: res.status, code: e.code, ...(e.details === undefined ? {} : { details: e.details }) };
}

const MANAGER = 'SYN-T002';
const ENGINEER = 'SYN-T107';
const HR_ADMIN = 'SYN-H002';
const ON = '2026-12-02';
const submission = { recordOn: ON, answers: answers(ON), actionItems: [] };

beforeAll(async () => {
  await seedTestDatabase(env.DB);
});

describe("the proof of concept over HTTP: Tech Manager A's December check-in with Tech Engineer 07", () => {
  let id = '';

  it('answers 401 to a request without a session', async () => {
    const assignment = await assignmentFor(await person(ENGINEER), '2026-12');
    expect(await error(await call('POST', `/api/v1/assignments/${assignment.id}/start`, { body: {}, key: key() }))).toEqual({ status: 401, code: 'UNAUTHENTICATED' });
  });

  it('starts the check-in after the mount’s steps, with its version in ETag; a retry is a replay', async () => {
    const assignment = await assignmentFor(await person(ENGINEER), '2026-12');
    const k = key();
    const res = await call('POST', `/api/v1/assignments/${assignment.id}/start`, { as: MANAGER, body: {}, key: k });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Test-Route')).toBe('API-012 POST /api/v1/assignments/:id/start');
    expect(res.headers.get(ETAG_HEADER)).toBe('"1"');
    expect(res.headers.get(IDEMPOTENCY_REPLAYED_HEADER)).toBeNull();
    const view = RecordFull.parse(await res.json());
    id = view.id;
    const again = await call('POST', `/api/v1/assignments/${assignment.id}/start`, { as: MANAGER, body: {}, key: k });
    expect([again.status, again.headers.get(IDEMPOTENCY_REPLAYED_HEADER)]).toEqual([200, 'true']);
    expect(RecordFull.parse(await again.json()).id).toBe(id);
  });

  it('refuses a start without its Idempotency-Key or with a body it does not take', async () => {
    const assignment = await assignmentFor(await person(ENGINEER), '2026-12');
    expect(await error(await call('POST', `/api/v1/assignments/${assignment.id}/start`, { as: MANAGER, body: {} }))).toEqual({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: { header: 'Idempotency-Key' },
    });
    expect(await error(await call('POST', `/api/v1/assignments/${assignment.id}/start`, { as: MANAGER, body: { extra: 1 }, key: key() }))).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
    });
    expect(await error(await call('POST', '/api/v1/assignments/not-an-id/start', { as: MANAGER, body: {}, key: key() }))).toEqual({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: { fields: ['id'] },
    });
  });

  it('saves the draft only under a well-formed, current If-Match', async () => {
    const draft = { recordOn: ON, answers: answers(ON).slice(0, 2), actionItems: [] };
    const path = `/api/v1/records/${id}/draft`;
    const missing = { status: 400, code: 'VALIDATION_FAILED', details: { header: 'If-Match' } };
    expect(await error(await call('PUT', path, { as: MANAGER, body: draft }))).toEqual(missing);
    expect(await error(await call('PUT', path, { as: MANAGER, body: draft, ifMatch: '1' }))).toEqual(missing); // unquoted
    expect(await error(await call('PUT', path, { as: MANAGER, body: draft, ifMatch: 9 }))).toEqual({
      status: 409,
      code: 'CONFLICT_STALE',
      details: { version: 1, state: 'draft' },
    });
    expect(await error(await call('PUT', path, { as: MANAGER, body: draft, ifMatch: 1, contentType: 'text/plain' }))).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    const res = await call('PUT', path, { as: MANAGER, body: draft, ifMatch: 1 });
    expect([res.status, res.headers.get(ETAG_HEADER)]).toEqual([200, '"2"']);
    expect(DraftSaved.parse(await res.json()).version).toBe(2);
  });

  it('refuses a body over 64 KB', async () => {
    const big = { recordOn: ON, answers: [{ type: 'text', questionId: 'x', value: 'a'.repeat(70 * 1024) }], actionItems: [] };
    expect(await error(await call('PUT', `/api/v1/records/${id}/draft`, { as: MANAGER, body: big, ifMatch: 2 }))).toEqual({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
  });

  it('submits with both headers, and answers a retry with the same key as a replay', async () => {
    const path = `/api/v1/records/${id}/submit`;
    expect(await error(await call('POST', path, { as: MANAGER, body: submission, ifMatch: 2 }))).toEqual({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: { header: 'Idempotency-Key' },
    });
    expect(await error(await call('POST', path, { as: MANAGER, body: submission, key: key() }))).toEqual({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: { header: 'If-Match' },
    });
    const k = key();
    const res = await call('POST', path, { as: MANAGER, body: submission, key: k, ifMatch: 2 });
    expect([res.status, res.headers.get(ETAG_HEADER)]).toEqual([200, '"3"']);
    expect(RecordFull.parse(await res.json())).toMatchObject({ state: 'submitted', currentSeq: 1, version: 3 });
    const again = await call('POST', path, { as: MANAGER, body: submission, key: k, ifMatch: 2 });
    expect([again.status, again.headers.get(IDEMPOTENCY_REPLAYED_HEADER), again.headers.get(ETAG_HEADER)]).toEqual([200, 'true', '"3"']);
  });

  it('serves each reader their view, and a version by its number', async () => {
    const mine = await call('GET', `/api/v1/records/${id}`, { as: ENGINEER });
    expect([mine.status, mine.headers.get(ETAG_HEADER)]).toEqual([200, '"3"']);
    expect(RecordFull.parse(await mine.json()).subject.id).toBe((await person(ENGINEER)).personId);
    expect(RecordMetadata.parse(await (await call('GET', `/api/v1/records/${id}`, { as: HR_ADMIN })).json()).view).toBe('metadata');
    const v1 = await call('GET', `/api/v1/records/${id}/versions/1`, { as: ENGINEER });
    expect(RecordVersion.parse(await v1.json()).seq).toBe(1);
    expect(await error(await call('GET', `/api/v1/records/${id}/versions/0`, { as: ENGINEER }))).toEqual({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: { fields: ['seq'] },
    });
    expect(await error(await call('GET', `/api/v1/records/${id}/versions/1`, { as: HR_ADMIN }))).toEqual({ status: 403, code: 'FORBIDDEN' });
  });

  it('takes the acknowledgement, and asks an amend for its reason first', async () => {
    const ack = await call('POST', `/api/v1/records/${id}/acknowledge`, { as: ENGINEER, body: { note: 'Agreed.' }, key: key() });
    expect([ack.status, ack.headers.get(ETAG_HEADER)]).toEqual([200, '"4"']);
    expect(RecordFull.parse(await ack.json()).ackNote).toBe('Agreed.');
    expect(await error(await call('POST', `/api/v1/records/${id}/amend`, { as: MANAGER, body: submission, key: key() }))).toEqual({
      status: 422,
      code: 'REASON_REQUIRED',
      details: { fields: ['reasonCode'] },
    });
    const amended = await call('POST', `/api/v1/records/${id}/amend`, { as: MANAGER, body: { ...submission, reasonCode: 'correction' }, key: key() });
    expect(RecordFull.parse(await amended.json())).toMatchObject({ currentSeq: 2, version: 5, ack: { state: 'awaiting' } });
  });
});

describe('discard over HTTP (API-016)', () => {
  it('answers 204, and 204 again to a retry with the same key, marked as a replay', async () => {
    const manager = await person(MANAGER);
    const a = await one<{ id: string }>(
      `SELECT a.id FROM assignment a JOIN cycle c ON c.id = a.cycle_id
        WHERE c.period_key = '2026-12' AND a.state = 'pending' AND a.accountable_person_id = ? ORDER BY a.id LIMIT 1`,
      manager.personId,
    );
    const started = RecordFull.parse(await (await call('POST', `/api/v1/assignments/${a.id}/start`, { as: MANAGER, body: {}, key: key() })).json());
    const path = `/api/v1/records/${started.id}/draft`;
    expect(await error(await call('DELETE', path, { as: MANAGER }))).toEqual({ status: 400, code: 'VALIDATION_FAILED', details: { header: 'Idempotency-Key' } });
    const k = key();
    const res = await call('DELETE', path, { as: MANAGER, key: k });
    expect([res.status, await res.text(), res.headers.get(IDEMPOTENCY_REPLAYED_HEADER)]).toEqual([204, '', null]);
    const again = await call('DELETE', path, { as: MANAGER, key: k });
    expect([again.status, again.headers.get(IDEMPOTENCY_REPLAYED_HEADER)]).toEqual([204, 'true']);
    expect(await error(await call('GET', `/api/v1/records/${started.id}`, { as: MANAGER }))).toEqual({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('own action items over HTTP (API-010)', () => {
  it('marks the subject’s own item done, and takes only `{ "state": "done" }`', async () => {
    const item = await one<{ id: string; subject: string }>(
      `SELECT i.id, p.employee_number AS subject FROM action_item i JOIN person p ON p.id = i.subject_person_id
        WHERE i.state = 'open' AND i.owner = 'self' AND p.employee_number = 'SYN-T201'`,
    );
    const path = `/api/v1/me/action-items/${item.id}`;
    expect(await error(await call('PATCH', path, { as: item.subject, body: { state: 'dropped' }, key: key() }))).toEqual({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: { fields: ['state'] },
    });
    const res = await call('PATCH', path, { as: item.subject, body: { state: 'done' }, key: key() });
    expect(res.status).toBe(200);
    expect(ActionItem.parse(await res.json())).toMatchObject({ id: item.id, state: 'done' });
  });
});

describe('mounted without onError', () => {
  it("leaves errors to the app's mapper, from a handler and from a step", async () => {
    const parent = new Hono();
    parent.route(
      '/',
      checkinRoutes({
        context: async () => context(await person(MANAGER)),
        steps: (route) => (route.id === 'API-014' ? [() => Promise.reject(new AppError('UNAUTHENTICATED', { reason: 'test_step' }))] : []),
      }),
    );
    parent.onError((err, c) => {
      const e = toAppError(err);
      return c.json({ mapped: e.code }, e.status as 400);
    });
    const id = crypto.randomUUID();
    const submit = await parent.request(`/api/v1/records/${id}/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect([submit.status, await submit.json()]).toEqual([400, { mapped: 'VALIDATION_FAILED' }]);
    const read = await parent.request(`/api/v1/records/${id}`);
    expect([read.status, await read.json()]).toEqual([401, { mapped: 'UNAUTHENTICATED' }]);
  });
});
