// WI-LL-15 served by pms-web (08 §7.1, §7.3, §12.1): the proof-of-concept loop through the app as deployed, on the
// seed. Personas sign in; the Tech manager finds the check-in in My tasks, starts, saves and submits it; the report
// reads it, acknowledges it and closes an action item they own, and the tasks clear; a persona outside those
// relationships gets 404. Without CONTENT_KEK_V1 only the content routes refuse. The seed and its people are
// synthetic, the access code is made at run time, and the KEK is the tests' own (db/seed/testkit.ts). The clock is
// fixed where AG-06's tests fix it.
import { env } from 'cloudflare:test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sessionIdHash } from '@pms/access';
import {
  ActionItem,
  ApiErrorBody,
  DraftSaved,
  ETAG_HEADER,
  EntityTag,
  IDEMPOTENCY_KEY_HEADER,
  IF_MATCH_HEADER,
  MyTasks,
  RecordFull,
  REQUEST_ID_HEADER,
  Session,
} from '@pms/contracts/api';
import { seedTestDatabase, TEST_KEK } from '../../../db/seed/testkit.ts';
import { createApp } from './app';
import { type Bindings, IDLE_REMAINING_HEADER } from './http';
import { cookieOf, randomSecret, spa, testEnv, type TestEnv } from './test-fakes';

/** 11:00 IST on 2 December 2026: December's check-ins opened on the 1st. */
const NOW = '2026-12-02T05:30:00.000Z';
const ON = '2026-12-02';

const code = randomSecret();
const e = testEnv(env.DB, { ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: code, ...(TEST_KEK as Partial<Bindings>) });
/** The same build and secrets without CONTENT_KEK_V1. */
const bare: TestEnv = { ...e };
delete bare.CONTENT_KEK_V1;
const built = { kek: createApp(e), bare: createApp(bare) };

beforeAll(async () => {
  await seedTestDatabase(env.DB);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

afterAll(() => {
  vi.useRealTimers();
});

async function one<T>(sql: string, ...binds: unknown[]): Promise<T> {
  const row = await env.DB.prepare(sql)
    .bind(...binds)
    .first<T>();
  if (row === null) throw new Error(`no row: ${sql}`);
  return row;
}

async function all<T>(sql: string, ...binds: unknown[]): Promise<T[]> {
  return (
    await env.DB.prepare(sql)
      .bind(...binds)
      .all<T>()
  ).results;
}

const personId = async (employeeNumber: string) => (await one<{ id: string }>('SELECT id FROM person WHERE employee_number = ?1', employeeNumber)).id;

/** A persona's sign-in (API-164), as SCR-01 sends it: the session id from its cookie. */
async function signIn(key: string, build: keyof typeof built = 'kek'): Promise<string> {
  const init = { method: 'POST', headers: { ...spa(), 'Content-Type': 'application/json' }, body: JSON.stringify({ key, accessCode: code, mode: 'login' }) };
  const res = await built[build].request('https://pms.test/auth/persona', init, build === 'kek' ? e : bare);
  expect(res.status).toBe(204);
  const sid = cookieOf(res);
  if (sid === undefined) throw new Error(`no session for ${key}`);
  return sid;
}

interface Call {
  readonly sid: string;
  readonly body?: unknown;
  readonly key?: boolean;
  readonly ifMatch?: number;
  readonly build?: keyof typeof built;
}

/** A request from the SPA, as its API client sends it (§7.1): same origin, the CSRF header and the session cookie. */
function call(method: string, path: string, o: Call): Promise<Response> {
  const headers: Record<string, string> = spa(o.sid);
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (o.key === true) headers[IDEMPOTENCY_KEY_HEADER] = crypto.randomUUID();
  if (o.ifMatch !== undefined) headers[IF_MATCH_HEADER] = EntityTag.encode(o.ifMatch);
  const init = { method, headers, ...(o.body === undefined ? {} : { body: JSON.stringify(o.body) }) };
  const build = o.build ?? 'kek';
  return Promise.resolve(built[build].request(`https://pms.test${path}`, init, build === 'kek' ? e : bare));
}

/** API-007: the person's tasks. Metadata only, so never audited. */
async function tasksOf(sid: string, build: keyof typeof built = 'kek'): Promise<MyTasks['tasks']> {
  const res = await call('GET', '/api/v1/me/tasks', { sid, build });
  expect(res.status).toBe(200);
  expect(await all('SELECT seq FROM audit_event WHERE request_id = ?1', res.headers.get(REQUEST_ID_HEADER))).toEqual([]);
  return MyTasks.parse(await res.json()).tasks;
}

async function errorOf(res: Response): Promise<{ status: number; code: string }> {
  return { status: res.status, code: ApiErrorBody.parse(await res.json()).error.code };
}

/** Tech's monthly answers for a conversation on `on`. */
const answers = (on: string) => [
  { type: 'date' as const, questionId: 'conversation_date', value: on },
  { type: 'pointers' as const, questionId: 'pointers', value: ['Delivered the planned work for the month.', 'Next month, focus on test coverage.'] },
  { type: 'concern_flag' as const, questionId: 'concern_flag', value: false },
];
const ITEM = { text: 'Write up the design notes before the next sprint starts', owner: 'self' as const, dueOn: '2026-12-23', state: 'open' as const };

/** Every table's row count, with the record's row and the session's: what a refused request must leave as it was. */
async function snapshot(recordId: string, sid: string) {
  const tables = await all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name",
  );
  const res = await env.DB.batch<{ n: number }>(tables.map((t) => env.DB.prepare(`SELECT count(*) AS n FROM "${t.name}"`)));
  const counts = Object.fromEntries(tables.map((t, i) => [t.name, res[i]?.results[0]?.n]));
  const record = await one('SELECT * FROM record WHERE id = ?1', recordId);
  const session = await one('SELECT * FROM session WHERE id_hash = ?1', await sessionIdHash(sid, e.SESSION_PEPPER ?? ''));
  return { counts, record, session };
}

describe("the proof of concept on pms-web: Tech Manager A's December check-in with Tech Engineer 07", () => {
  let manager = '';
  let engineer = '';
  let assignmentId = '';
  let recordId = '';
  let itemId = '';
  /** Each audited request: its request id, the session that made it and the action it writes. */
  const audited: { rid: string; sid: string; action: string }[] = [];
  const audit = (res: Response, sid: string, action: string) => audited.push({ rid: res.headers.get(REQUEST_ID_HEADER) ?? '', sid, action });
  /** The manager's task to hold this check-in, if listed (API-007). */
  const holdTask = async () => (await tasksOf(manager)).filter((t) => t.kind === 'hold_checkin' && t.assignmentId === assignmentId);

  it('the manager signs in by persona, sees the check-in to hold (API-007) and starts it (API-012), through the API steps', async () => {
    manager = await signIn('tech_manager');
    assignmentId = (
      await one<{ id: string }>(
        `SELECT a.id FROM assignment a JOIN cycle c ON c.id = a.cycle_id
          WHERE a.subject_person_id = ?1 AND a.kind = 'checkin' AND c.period_key = '2026-12'`,
        await personId('SYN-T107'),
      )
    ).id;
    expect(await holdTask()).toMatchObject([
      { kind: 'hold_checkin', state: 'pending', recordId: null, subject: { id: await personId('SYN-T107') }, cycle: { periodKey: '2026-12' }, onBehalfOf: null },
    ]);
    const res = await call('POST', `/api/v1/assignments/${assignmentId}/start`, { sid: manager, body: {}, key: true });
    expect(res.status).toBe(200);
    expect(res.headers.get(ETAG_HEADER)).toBe('"1"');
    // the session step ran: the idle deadline of a session made at this instant (§8.3)
    expect(res.headers.get(IDLE_REMAINING_HEADER)).toBe('1800');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const view = RecordFull.parse(await res.json());
    expect(view).toMatchObject({ state: 'draft', currentSeq: 0, subject: { id: await personId('SYN-T107') }, author: { id: await personId('SYN-T002') } });
    recordId = view.id;
    audit(res, manager, 'checkin.start');
  });

  it('saves a draft under If-Match (API-015)', async () => {
    const draft = { recordOn: ON, answers: answers(ON).slice(0, 2), actionItems: [] };
    const res = await call('PUT', `/api/v1/records/${recordId}/draft`, { sid: manager, body: draft, ifMatch: 1 });
    expect([res.status, res.headers.get(ETAG_HEADER)]).toEqual([200, '"2"']);
    expect(DraftSaved.parse(await res.json())).toEqual({ version: 2, savedAt: NOW });
  });

  it('submits with Idempotency-Key and If-Match (API-017), with an action item the engineer owns', async () => {
    const res = await call('POST', `/api/v1/records/${recordId}/submit`, { sid: manager, body: { recordOn: ON, answers: answers(ON), actionItems: [ITEM] }, key: true, ifMatch: 2 });
    expect([res.status, res.headers.get(ETAG_HEADER)]).toEqual([200, '"3"']);
    const view = RecordFull.parse(await res.json());
    expect(view).toMatchObject({ state: 'submitted', currentSeq: 1, version: 3, ack: { state: 'awaiting' } });
    expect(view.current?.actionItems).toMatchObject([{ text: ITEM.text, owner: 'self', state: 'open' }]);
    itemId = view.current?.actionItems[0]?.id ?? '';
    audit(res, manager, 'checkin.submit');
  });

  it('the engineer signs in by persona, reads it (API-014) and acknowledges it (API-019), which clears both tasks (API-007)', async () => {
    engineer = await signIn('tech_engineer');
    const ackTask = async () => (await tasksOf(engineer)).filter((t) => t.kind === 'acknowledge_checkin' && t.recordId === recordId);
    expect(await ackTask()).toMatchObject([{ kind: 'acknowledge_checkin', recordOn: ON }]);
    const read = await call('GET', `/api/v1/records/${recordId}`, { sid: engineer });
    expect([read.status, read.headers.get(ETAG_HEADER)]).toEqual([200, '"3"']);
    const view = RecordFull.parse(await read.json());
    expect(view.current?.answers).toEqual(answers(ON));
    audit(read, engineer, 'checkin.view');
    const ack = await call('POST', `/api/v1/records/${recordId}/acknowledge`, { sid: engineer, body: { note: 'Agreed.' }, key: true });
    expect([ack.status, ack.headers.get(ETAG_HEADER)]).toEqual([200, '"4"']);
    expect(RecordFull.parse(await ack.json())).toMatchObject({ ack: { state: 'acknowledged' }, ackNote: 'Agreed.' });
    audit(ack, engineer, 'checkin.acknowledge');
    expect(await ackTask()).toEqual([]);
    expect(await holdTask()).toEqual([]);
  });

  it('the engineer closes the action item they own (API-010)', async () => {
    const res = await call('PATCH', `/api/v1/me/action-items/${itemId}`, { sid: engineer, body: { state: 'done' }, key: true });
    expect(res.status).toBe(200);
    expect(ActionItem.parse(await res.json())).toMatchObject({ id: itemId, owner: 'self', state: 'done' });
    audit(res, engineer, 'action_item.status');
  });

  it("answers 404 to a persona outside the record's relationships, as for a record that doesn't exist (API-014)", async () => {
    const outsider = await signIn('receiving_manager');
    expect(await errorOf(await call('GET', `/api/v1/records/${recordId}`, { sid: outsider }))).toEqual({ status: 404, code: 'NOT_FOUND' });
    expect(await errorOf(await call('GET', `/api/v1/records/${crypto.randomUUID()}`, { sid: outsider }))).toEqual({ status: 404, code: 'NOT_FOUND' });
  });

  it('audits each step once, with its request id, its session and its origin', async () => {
    expect(audited.map((a) => a.action)).toEqual(['checkin.start', 'checkin.submit', 'checkin.view', 'checkin.acknowledge', 'action_item.status']);
    for (const a of audited) {
      const rows = await all('SELECT action, session_id_hash, ip_prefix, ua_hash IS NOT NULL AS ua FROM audit_event WHERE request_id = ?1', a.rid);
      expect(rows).toEqual([{ action: a.action, session_id_hash: await sessionIdHash(a.sid, e.SESSION_PEPPER ?? ''), ip_prefix: '192.0.2.0/24', ua: 1 }]);
    }
  });

  it('without CONTENT_KEK_V1: API-014 answers 500 INTERNAL and writes nothing, while sign-in, API-005 and API-007 still answer', async () => {
    const head = await signIn('tech_head', 'bare');
    const session = await call('GET', '/api/v1/session', { sid: head, build: 'bare' });
    expect(session.status).toBe(200);
    expect(Session.parse(await session.json()).person.id).toBe(await personId('SYN-T001'));
    await tasksOf(head, 'bare');
    const before = await snapshot(recordId, head);
    expect(before.counts.audit_event).toBeGreaterThan(0);
    expect(await errorOf(await call('GET', `/api/v1/records/${recordId}`, { sid: head, build: 'bare' }))).toEqual({ status: 500, code: 'INTERNAL' });
    expect(await snapshot(recordId, head)).toEqual(before);
    // With the key, the same read is answered and audited: the refusal above held back a write, not nothing.
    const read = await call('GET', `/api/v1/records/${recordId}`, { sid: head });
    expect(read.status).toBe(200);
    expect(await all('SELECT action FROM audit_event WHERE request_id = ?1', read.headers.get(REQUEST_ID_HEADER))).toEqual([{ action: 'checkin.view' }]);
  });
});
