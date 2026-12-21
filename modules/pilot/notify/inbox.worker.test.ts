// The inbox (API-405 to API-408; P12) and the self-feedback hook (#8): only the viewer's own items, newest first; unread is not read and not
// done (done = set, or a reminder past its deadline, worked out on read); GETs never write; reading touches only the viewer's own rows.
// Synthetic people only.
import { env } from 'cloudflare:test';
import type { PilotNotificationCount, PilotNotificationList, PilotNotificationRead, PilotSelfFeedbackWritten } from '@pms/contracts/api';
import { PILOT_SF_LEGACY_QUESTIONS } from '@pms/contracts/api';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createTestOrg, NOW, rows, type TestOrg, type TestPerson } from '../../workspace/core/testkit.ts';
import { selfFeedbackEndpoints } from '../self-feedback/endpoints.ts';
import { notifyEndpoints as table } from './endpoints.ts';
import { notify, settle } from './notify.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const at = (iso: string) => iso as IsoInstant;
const day = (iso: string) => iso as IsoDate;
const run = async <T>(who: TestPerson, id: string, input: { params?: Record<string, string>; query?: Record<string, string> } = {}): Promise<T> =>
  call<T>(table, id, await org.ctx(who), input);
const list = (who: TestPerson, show?: 'unread' | 'all') => run<PilotNotificationList>(who, 'API-405', show === undefined ? {} : { query: { show } });
const count = (who: TestPerson) => run<PilotNotificationCount>(who, 'API-406');
const versions = (key: string) => rows<{ version: number; read_at: string | null }>('SELECT version, read_at FROM pilot_notification WHERE dedupe_key = ?1', key);

describe('listing and counting', () => {
  it("shows only the viewer's own items, newest first, with the kind's link and the numbers it kept", async () => {
    const who = org.managerA;
    await notify(env.DB, { personId: who.id, kind: 'rating_due', dedupeKey: 'in:a1', params: { count: 3, periodId: '2026-11' }, dueOn: day('2026-12-31') }, at('2026-12-01T04:00:00.000Z'));
    await notify(env.DB, { personId: who.id, kind: 'checkin_due', dedupeKey: 'in:a2', params: { count: 2, month: '2026-11' }, dueOn: day('2026-12-31') }, at('2026-12-05T04:00:00.000Z'));
    await notify(env.DB, { personId: org.reportA1.id, kind: 'checkin_due', dedupeKey: 'in:other', params: { count: 1, month: '2026-11' }, dueOn: day('2026-12-31') }, at('2026-12-06T04:00:00.000Z'));
    const mine = await list(who);
    expect(mine.unread).toBe(2);
    expect(mine.items.map((i) => i.kind)).toEqual(['checkin_due', 'rating_due']); // newest first; the other person's item is not here
    expect(mine.items[0]).toMatchObject({ href: '/kpis', count: 2, month: '2026-11', periodId: null, dueOn: '2026-12-31', readAt: null, doneAt: null, done: false });
    expect(mine.items[1]).toMatchObject({ href: '/team', count: 3, periodId: '2026-11', month: null });
    expect(await count(who)).toEqual({ unread: 2 });
    expect(await count(org.reportA1)).toEqual({ unread: 1 });
    expect(await count(org.admin)).toEqual({ unread: 0 });
  });

  it('holds an event with no count at 0 and never shows text', async () => {
    await notify(env.DB, { personId: org.reportB1.id, kind: 'self_feedback_asked', dedupeKey: 'in:event', subjectId: 'sf-1' }, NOW);
    const item = (await list(org.reportB1)).items[0];
    expect(item).toMatchObject({ kind: 'self_feedback_asked', href: '/self-feedback', count: 0, dueOn: null, periodId: null, month: null });
    expect(Object.keys(item as object).sort()).toEqual(['count', 'createdAt', 'done', 'doneAt', 'dueOn', 'href', 'id', 'kind', 'month', 'periodId', 'readAt']);
  });

  it('takes a settled item and a reminder past its deadline out of the unread view and the count, and shows both as done in All', async () => {
    const who = org.reportA2;
    await notify(env.DB, { personId: who.id, kind: 'checkin_due', dedupeKey: 'dn:settled', params: { count: 1, month: '2026-10' }, dueOn: day('2026-12-31') }, at('2026-12-02T04:00:00.000Z'));
    await notify(env.DB, { personId: who.id, kind: 'checkin_last_call', dedupeKey: 'dn:past', params: { count: 1, month: '2026-10' }, dueOn: day('2026-12-08') }, at('2026-12-03T04:00:00.000Z'));
    await notify(env.DB, { personId: who.id, kind: 'checkin_last_call', dedupeKey: 'dn:today', params: { count: 1, month: '2026-11' }, dueOn: day('2026-12-09') }, at('2026-12-04T04:00:00.000Z'));
    await notify(env.DB, { personId: who.id, kind: 'self_feedback_asked', dedupeKey: 'dn:event' }, at('2026-12-05T04:00:00.000Z'));
    await settle(env.DB, 'dn:settled', NOW);
    const unread = await list(who);
    expect(unread.items.map((i) => i.id)).toHaveLength(2); // the one due today (the deadline is the last day it counts) and the event
    expect(unread.unread).toBe(2);
    expect((await count(who)).unread).toBe(2);
    const all = await list(who, 'all');
    expect(all.items.map((i) => i.done)).toEqual([false, false, true, true]); // newest first: event, today's, the past one, the settled one
    expect(all.items.at(-1)?.doneAt).not.toBeNull();
    expect(all.items.at(-2)).toMatchObject({ doneAt: null, done: true }); // done by date, not stored
    expect(all.unread).toBe(2);
  });

  it('never writes on a read: the list and the count leave every row as it was', async () => {
    const before = await rows('SELECT id, version, read_at, done_at, updated_at FROM pilot_notification ORDER BY id');
    await list(org.reportA2, 'all');
    await count(org.reportA2);
    expect(await rows('SELECT id, version, read_at, done_at, updated_at FROM pilot_notification ORDER BY id')).toEqual(before);
  });

  it('holds an answer to 100 items, newest first, and counts every unread one', async () => {
    const who = org.managerB;
    for (let i = 0; i < 105; i += 1) {
      await notify(env.DB, { personId: who.id, kind: 'self_feedback_asked', dedupeKey: `many:${String(i).padStart(3, '0')}` }, at(`2026-12-0${1 + (i % 8)}T0${i % 10}:00:00.000Z`));
    }
    const all = await list(who, 'all');
    expect(all.items).toHaveLength(100);
    expect(all.unread).toBe(105);
    const times = all.items.map((i) => i.createdAt);
    expect([...times].sort().reverse()).toEqual(times);
  });
});

describe('reading', () => {
  it('marks one of my items read once, returns the count after, and leaves the other items alone', async () => {
    const who = org.managerA;
    const [first, second] = (await list(who)).items;
    const after = await run<PilotNotificationRead>(who, 'API-407', { params: { id: (first as { id: string }).id } });
    expect(after).toEqual({ unread: 1 });
    expect((await list(who)).items.map((i) => i.id)).toEqual([(second as { id: string }).id]);
    expect((await list(who, 'all')).items.find((i) => i.id === first?.id)?.readAt).not.toBeNull();
    const key = (await rows<{ dedupe_key: string }>('SELECT dedupe_key FROM pilot_notification WHERE id = ?1', first?.id))[0]?.dedupe_key as string;
    expect(await versions(key)).toMatchObject([{ version: 2 }]);
    // again: nothing changes (no version bump)
    expect(await run<PilotNotificationRead>(who, 'API-407', { params: { id: (first as { id: string }).id } })).toEqual({ unread: 1 });
    expect(await versions(key)).toMatchObject([{ version: 2 }]);
  });

  it("answers another person's item, and one that does not exist, with NOT_FOUND, and changes nothing", async () => {
    const theirs = (await list(org.reportA1)).items[0] as { id: string };
    await expect(run(org.managerA, 'API-407', { params: { id: theirs.id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(org.admin, 'API-407', { params: { id: theirs.id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(org.managerA, 'API-407', { params: { id: '00000000-0000-4000-8000-000000000000' } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await list(org.reportA1)).unread).toBe(1);
  });

  it('marks all of mine read and no one else\u2019s', async () => {
    const before = (await count(org.reportA1)).unread;
    expect(await run<PilotNotificationRead>(org.managerB, 'API-408')).toEqual({ unread: 0 });
    expect((await list(org.managerB)).items).toEqual([]);
    expect((await list(org.managerB, 'all')).items).toHaveLength(100);
    expect((await count(org.reportA1)).unread).toBe(before);
    // a second time makes no change
    expect(await run<PilotNotificationRead>(org.managerB, 'API-408')).toEqual({ unread: 0 });
  });
});

describe('self feedback asked (#8)', () => {
  const sf = async <T>(who: TestPerson, id: string, input: { params?: Record<string, string>; body?: unknown } = {}): Promise<T> =>
    call<T>(selfFeedbackEndpoints, id, await org.ctx(who), input);
  const answers = PILOT_SF_LEGACY_QUESTIONS.map((q) => ({ questionId: q.id, answer: 'Shipped it' }));
  const items = (who: TestPerson) => rows<{ dedupe_key: string; subject_id: string | null; done_at: string | null; params_json: string }>(
    `SELECT dedupe_key, subject_id, done_at, params_json FROM pilot_notification WHERE person_id = ?1 AND kind = 'self_feedback_asked'`,
    who.id,
  );

  it('makes an item for the person when their manager asks, with no text, and the bell counts it', async () => {
    const before = (await count(org.reportA1)).unread;
    const asked = await sf<PilotSelfFeedbackWritten>(org.managerA, 'API-383', { body: { personId: org.reportA1.id, note: 'Before our one to one, please' } });
    expect(await items(org.reportA1)).toEqual([{ dedupe_key: `sf_asked:${asked.id}`, subject_id: asked.id, done_at: null, params_json: '{}' }]);
    const mine = (await list(org.reportA1)).items[0];
    expect(mine).toMatchObject({ kind: 'self_feedback_asked', href: '/self-feedback', done: false });
    expect((await count(org.reportA1)).unread).toBe(before + 1);
    expect(JSON.stringify(await rows('SELECT * FROM pilot_notification WHERE dedupe_key = ?1', `sf_asked:${asked.id}`))).not.toContain('Before our one');
  });

  it('settles the item when the person answers the request, and leaves it unsettled when they give feedback unasked', async () => {
    const open = (await sf<{ open: { id: string } | null }>(org.reportA1, 'API-380')).open as { id: string };
    await sf(org.reportA1, 'API-381', { body: { answers } }); // unasked: the open request's item stays
    expect((await items(org.reportA1))[0]?.done_at).toBeNull();
    await sf(org.reportA1, 'API-381', { body: { answers, requestId: open.id } });
    expect((await items(org.reportA1))[0]?.done_at).not.toBeNull();
    const unread = (await list(org.reportA1)).items.filter((i) => i.kind === 'self_feedback_asked' && !i.done);
    expect(unread).toEqual([]);
  });

  it('settles the item when the asker withdraws the request', async () => {
    const asked = await sf<PilotSelfFeedbackWritten>(org.managerA, 'API-383', { body: { personId: org.reportA2.id } });
    expect((await items(org.reportA2)).find((i) => i.dedupe_key === `sf_asked:${asked.id}`)?.done_at).toBeNull();
    await sf(org.managerA, 'API-384', { params: { id: asked.id } });
    expect((await items(org.reportA2)).find((i) => i.dedupe_key === `sf_asked:${asked.id}`)?.done_at).not.toBeNull();
  });

  it('does not make an item for a refused ask', async () => {
    const before = await rows('SELECT id FROM pilot_notification');
    await expect(sf(org.reportA2, 'API-383', { body: { personId: org.reportA1.id } })).rejects.toBeTruthy();
    expect(await rows('SELECT id FROM pilot_notification')).toEqual(before);
  });
});
