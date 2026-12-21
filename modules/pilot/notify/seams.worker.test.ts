// The P12 seams end to end, through the endpoints only, on a database as production starts (synthetic people only): "run reminders now"
// (API-411) makes the reminders and flushes the outbox; the inbox (API-405) and the bell's count (API-406) show them to the right person
// with the kind's link and the numbers; a check-in (API-375) and a rating (API-376) settle them, so the count drops; a second run makes
// nothing again. NOW is Wednesday 9 December 2026, 11:00 IST: November's check-ins and monthly ratings are owed until 31 December.
import { env } from 'cloudflare:test';
import type { PilotNotificationCount, PilotNotificationList, PilotNotifyRunResult, PilotWritten } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createTestOrg, type TestOrg, type TestPerson } from '../../workspace/core/testkit.ts';
import { kpisEndpoints } from '../kpis/endpoints.ts';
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
    // made in October, so November is a month it was open for: a check-in and a rating are owed for it
    await env.DB.prepare('UPDATE pilot_kpi SET created_at = ?2, version = version + 1 WHERE id = ?1').bind(made.id, '2026-10-01T04:30:00.000Z').run();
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
