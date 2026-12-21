// The P12 seams end to end, through the endpoints only, on a database as production starts (synthetic people only): "run reminders now"
// (API-411) makes the reminders and flushes the outbox; the inbox (API-405) and the bell's count (API-406) show them to the right person
// with the kind's link and the numbers; a check-in (API-375) and a rating (API-376) settle them, so the count drops; a second run makes
// nothing again. The email side: the run queues one email per person per day, its reminders grouped, and captures it here (no SMTP set);
// the admin's counts (API-409) show it; a pause (API-410) suppresses new email. NOW is Wednesday 9 December 2026, 11:00 IST: November's
// check-ins and monthly ratings are owed until 31 December.
import { env } from 'cloudflare:test';
import type { PilotNotificationCount, PilotNotificationList, PilotNotifyRunResult, PilotNotifySettings, PilotSelfFeedbackWritten, PilotWritten } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createTestOrg, rows, type TestOrg, type TestPerson } from '../../workspace/core/testkit.ts';
import { kpisEndpoints } from '../kpis/endpoints.ts';
import { selfFeedbackEndpoints } from '../self-feedback/endpoints.ts';
import { notifyEndpoints } from './endpoints.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const A1 = () => org.reportA1;
const MGR = () => org.managerA;

const runNow = async () => call<PilotNotifyRunResult>(notifyEndpoints, 'API-411', await org.ctx(org.admin));
const inbox = async (who: TestPerson) => call<PilotNotificationList>(notifyEndpoints, 'API-405', await org.ctx(who), { query: { show: 'all' } });
const bell = async (who: TestPerson) => (await call<PilotNotificationCount>(notifyEndpoints, 'API-406', await org.ctx(who))).unread;

describe('the reminders, the inbox and the writes that settle them', () => {
  it('makes a check-in and a rating reminder, shows them on the bell, and lets the check-in and the rating clear them', async () => {
    const made = await call<PilotWritten>(kpisEndpoints, 'API-372', await org.ctx(A1()), { body: { personId: A1().id, title: 'Ship the billing export' } });
    // made in October, so November is a month it was open for: a check-in and a rating are owed for it (its cadence too dates from then)
    await env.DB.prepare('UPDATE pilot_kpi SET created_at = ?2, checkin_from = NULL, version = version + 1 WHERE id = ?1').bind(made.id, '2026-10-01T04:30:00.000Z').run();
    expect(await bell(A1())).toBe(0);
    expect(await bell(MGR())).toBe(0);

    // one email each for the person and the manager, captured: nothing sends where no SMTP is set (email.ts)
    expect(await runNow()).toEqual({ today: '2026-12-09', made: 2, settled: 0, emailed: 2 });
    expect(await bell(A1())).toBe(1);
    expect(await bell(MGR())).toBe(1);
    expect((await inbox(A1())).items).toEqual([
      expect.objectContaining({ kind: 'checkin_due', href: '/kpis', count: 1, month: '2026-11', periodId: null, dueOn: '2026-12-31', done: false, readAt: null }),
    ]);
    expect((await inbox(MGR())).items).toEqual([
      expect.objectContaining({ kind: 'rating_due', href: '/team', count: 1, periodId: '2026-11', month: null, dueOn: '2026-12-31', done: false, readAt: null }),
    ]);

    await call(kpisEndpoints, 'API-375', await org.ctx(A1()), { params: { id: made.id, month: '2026-11' }, body: { comment: 'Export runs nightly.' } });
    expect(await bell(A1())).toBe(0);
    expect((await inbox(A1())).items).toEqual([expect.objectContaining({ kind: 'checkin_due', done: true })]);
    expect(await bell(MGR())).toBe(1); // the check-in clears the person's reminder, not the manager's

    await call(kpisEndpoints, 'API-376', await org.ctx(MGR()), { params: { id: made.id, periodId: '2026-11' }, body: { level: 3 } });
    expect(await bell(MGR())).toBe(0);
    expect((await inbox(MGR())).items).toEqual([expect.objectContaining({ kind: 'rating_due', done: true })]);

    // the next run finds nothing owed and nothing left to settle: the writes settled both
    expect(await runNow()).toEqual({ today: '2026-12-09', made: 0, settled: 0, emailed: 0 });
    expect(await bell(A1())).toBe(0);
    expect(await bell(MGR())).toBe(0);
  });
});

describe("the email the run queues, the admin panel's counts and the pause", () => {
  const settings = async (body?: { emailPaused: boolean }) =>
    call<PilotNotifySettings>(notifyEndpoints, body === undefined ? 'API-409' : 'API-410', await org.ctx(org.admin), body === undefined ? {} : { body });
  /** An own KPI of `who`, made through API-372, dated October so November is owed. */
  const ownKpi = async (who: TestPerson) => {
    const made = await call<PilotWritten>(kpisEndpoints, 'API-372', await org.ctx(who), { body: { personId: who.id, title: 'Keep the release notes current' } });
    await env.DB.prepare('UPDATE pilot_kpi SET created_at = ?2, checkin_from = NULL, version = version + 1 WHERE id = ?1').bind(made.id, '2026-10-01T04:30:00.000Z').run();
  };
  const emailOf = async (who: TestPerson) =>
    rows<{ status: string; params_json: string }>(`SELECT status, params_json FROM notification WHERE template_key IN ('PLT-01','PLT-02') AND recipient_person_id = ?1`, who.id);

  it("groups a person's reminders of the day into one email, captures it where nothing sends, counts it, and a pause suppresses new email", async () => {
    const before = await settings();
    expect(before).toMatchObject({ emailPaused: false, mode: 'capture' });

    // Manager B owes a check-in on their own KPI and a rating of Report B1's; Report B1 owes a check-in; the head owes Manager B's rating
    await ownKpi(org.managerB);
    await ownKpi(org.reportB1);
    expect(await runNow()).toEqual({ today: '2026-12-09', made: 4, settled: 0, emailed: 3 });

    const [managerB] = await emailOf(org.managerB);
    expect(managerB?.status).toBe('captured');
    expect((JSON.parse(managerB?.params_json ?? '{}') as { items: { kind: string }[] }).items.map((i) => i.kind).sort()).toEqual(['checkin_due', 'rating_due']);
    expect(await emailOf(org.managerB)).toHaveLength(1);
    expect((await emailOf(org.reportB1)).map((r) => r.status)).toEqual(['captured']);
    expect((await emailOf(org.head)).map((r) => r.status)).toEqual(['captured']);

    const after = await settings();
    expect(after.outbox).toEqual({ ...before.outbox, captured: before.outbox.captured + 3 });

    // paused: a new email (Manager B asks Report B1 for self feedback) is suppressed when it is queued, and the run has nothing to send
    expect(await settings({ emailPaused: true })).toMatchObject({ emailPaused: true });
    await call<PilotSelfFeedbackWritten>(selfFeedbackEndpoints, 'API-383', await org.ctx(org.managerB), { body: { personId: org.reportB1.id } });
    expect((await emailOf(org.reportB1)).map((r) => r.status).sort()).toEqual(['captured', 'suppressed']);
    expect((await settings()).outbox).toEqual({ ...after.outbox, suppressed: after.outbox.suppressed + 1 });
    expect(await runNow()).toEqual({ today: '2026-12-09', made: 0, settled: 0, emailed: 0 });
    expect(await settings({ emailPaused: false })).toMatchObject({ emailPaused: false });
  });
});
