// The notify seam (P12) on a database as production starts: an item is made once for its dedupe key, settled once (the version trigger
// holds), purged after 90 days; "done" read in SQL and in code agree; every notify route is built (none is a stub any more).
// Synthetic people only.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { PILOT_NOTIFY_ENDPOINTS, type PilotNotificationKind } from '@pms/contracts/api';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import { prepare } from '@pms/workspace';
import { call, createTestOrg, NOW, rows, type TestOrg } from '../../workspace/core/testkit.ts';
import { notifyEndpoints } from './endpoints.ts';
import { isDone, NOT_DONE_SQL, notify, purgeOld, settle } from './notify.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const at = (iso: string) => iso as IsoInstant;
const day = (iso: string) => iso as IsoDate;
const itemOf = (key: string) =>
  rows<{ kind: string; person_id: string; params_json: string; due_on: string | null; done_at: string | null; version: number }>(
    'SELECT kind, person_id, params_json, due_on, done_at, version FROM pilot_notification WHERE dedupe_key = ?1',
    key,
  );

describe('notify', () => {
  it('makes an item once for its dedupe key, with its numbers and deadline', async () => {
    const input = { personId: org.managerA.id, kind: 'rating_due' as const, dedupeKey: 'rating_due:test:2026-11', params: { count: 3, periodId: '2026-11' }, dueOn: day('2026-12-31') };
    expect(await notify(env.DB, input, NOW)).toBe(true);
    expect(await notify(env.DB, { ...input, params: { count: 9 } }, NOW)).toBe(false); // a repeat makes nothing, and changes nothing
    const made = await itemOf(input.dedupeKey);
    expect(made).toEqual([{ kind: 'rating_due', person_id: org.managerA.id, params_json: '{"count":3,"periodId":"2026-11"}', due_on: '2026-12-31', done_at: null, version: 1 }]);
  });

  it('refuses text in the params: numbers and ids only', async () => {
    const input = { personId: org.reportA1.id, kind: 'checkin_due' as const, dedupeKey: 'checkin_due:test:text', params: { note: 'free text' } as never };
    await expect(notify(env.DB, input, NOW)).rejects.toThrow();
    expect(await itemOf(input.dedupeKey)).toEqual([]);
  });

  it('settles an item once, as an UPDATE the version trigger accepts', async () => {
    const key = 'checkin_due:test:2026-11';
    await notify(env.DB, { personId: org.reportA1.id, kind: 'checkin_due', dedupeKey: key, params: { count: 1, month: '2026-11' }, dueOn: day('2026-12-31') }, NOW);
    expect(await settle(env.DB, key, at('2026-12-09T06:00:00.000Z'))).toBe(true);
    expect(await settle(env.DB, key, at('2026-12-09T07:00:00.000Z'))).toBe(false); // already done: untouched
    expect(await settle(env.DB, 'no:such:key', NOW)).toBe(false);
    expect(await itemOf(key)).toMatchObject([{ done_at: '2026-12-09T06:00:00.000Z', version: 2 }]);
  });

  it('purges what was made more than 90 days ago, and keeps the rest', async () => {
    await notify(env.DB, { personId: org.reportA2.id, kind: 'self_feedback_asked', dedupeKey: 'sf_asked:test:old', subjectId: org.reportA2.id }, at('2026-09-10T05:29:59.999Z'));
    await notify(env.DB, { personId: org.reportA2.id, kind: 'self_feedback_asked', dedupeKey: 'sf_asked:test:edge' }, at('2026-09-10T05:30:00.000Z'));
    expect(await purgeOld(env.DB, NOW)).toBe(1); // NOW is 9 December 2026, 05:30 UTC: 90 days before is 10 September, 05:30 UTC
    expect(await itemOf('sf_asked:test:old')).toEqual([]);
    expect(await itemOf('sf_asked:test:edge')).toHaveLength(1);
  });
});

describe('done, read on the fly', () => {
  it('is the same in SQL and in code: set done, or a reminder past its deadline; an event is never done by date', async () => {
    const who = org.reportB1.id;
    const today = '2026-12-09';
    await notify(env.DB, { personId: who, kind: 'checkin_last_call', dedupeKey: 'done:past', dueOn: day('2026-12-08') }, NOW);
    await notify(env.DB, { personId: who, kind: 'checkin_last_call', dedupeKey: 'done:today', dueOn: day(today) }, NOW);
    await notify(env.DB, { personId: who, kind: 'self_feedback_asked', dedupeKey: 'done:event' }, NOW);
    await notify(env.DB, { personId: who, kind: 'rating_due', dedupeKey: 'done:settled', dueOn: day('2026-12-31') }, NOW);
    await settle(env.DB, 'done:settled', NOW);
    const all = await rows<{ dedupe_key: string; kind: PilotNotificationKind; done_at: string | null; due_on: string | null }>(
      'SELECT dedupe_key, kind, done_at, due_on FROM pilot_notification WHERE person_id = ?1 ORDER BY dedupe_key',
      who,
    );
    const open = await prepare(env.DB, `SELECT dedupe_key FROM pilot_notification WHERE person_id = :who AND ${NOT_DONE_SQL} ORDER BY dedupe_key`, { who, today }).all<{ dedupe_key: string }>();
    expect(open.results.map((r) => r.dedupe_key)).toEqual(['done:event', 'done:today']);
    expect(all.filter((r) => !isDone({ kind: r.kind, doneAt: r.done_at, dueOn: r.due_on }, today)).map((r) => r.dedupe_key)).toEqual(['done:event', 'done:today']);
  });
});

describe('the routes', () => {
  it('are all built: every notify endpoint has its route, and none answers NOT_FOUND not_built (each is tested in its own file)', async () => {
    expect(notifyEndpoints.map((r) => r.contract.id).sort()).toEqual(Object.keys(PILOT_NOTIFY_ENDPOINTS).sort());
    const ctx = await org.ctx(org.admin);
    for (const id of ['API-405', 'API-406', 'API-409']) {
      await expect(call(notifyEndpoints, id, ctx), id).resolves.toBeDefined();
    }
  });
});
