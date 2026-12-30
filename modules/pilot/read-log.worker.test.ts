// Logged reads of written content (owner, 30 Dec; docs/dev/pilot.md): the person and their direct manager leave no event; a manager
// further up, an HR admin and an admin viewing as someone leave one for each reader, subject, kind and IST day.
import { PILOT_SF_LEGACY_QUESTIONS } from '@pms/contracts/api';
import type { WsContext } from '@pms/workspace';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createTestOrg, rows, type TestOrg, type TestPerson } from '../workspace/core/testkit.ts';
import { kpisEndpoints } from './kpis/endpoints.ts';
import { selfFeedbackEndpoints } from './self-feedback/endpoints.ts';

/** 23:30 IST on 9 December, and 00:30 IST on 10 December: the same UTC day, two IST days. */
const LATE = '2026-12-09T18:00:00.000Z';
const AFTER_MIDNIGHT = '2026-12-09T19:00:00.000Z';

let org: TestOrg;
let kpiId: string;

beforeAll(async () => {
  org = await createTestOrg();
  const person = org.reportA1;
  const made = await call<{ id: string }>(kpisEndpoints, 'API-372', await org.ctx(org.managerA), {
    body: { personId: person.id, title: 'A synthetic KPI', description: 'Synthetic description', period: 'monthly' },
  });
  kpiId = made.id;
  await call(kpisEndpoints, 'API-375', await org.ctx(person), { params: { id: kpiId, month: '2026-12' }, body: { comment: 'Synthetic check-in' } });
  await call(kpisEndpoints, 'API-376', await org.ctx(org.managerA), { params: { id: kpiId, periodId: '2026-12' }, body: { level: 3, comment: 'Synthetic comment' } });
  await call(selfFeedbackEndpoints, 'API-381', await org.ctx(person), {
    body: { answers: PILOT_SF_LEGACY_QUESTIONS.map((q) => ({ questionId: q.id, answer: 'Synthetic answer' })) },
  });
});

interface Read {
  actor: string | null;
  subject: string | null;
  kind: string;
  basis: string;
}
/** The audit trail is append-only, so each test reads from where it started. */
let mark = 0;
const clear = async () => {
  mark = Number((await rows<{ seq: number | null }>('SELECT MAX(seq) AS seq FROM audit_event'))[0]?.seq ?? 0);
};
const reads = () =>
  rows<Read>(
    `SELECT actor_person_ref AS actor, subject_person_ref AS subject, resource_type AS kind, basis FROM audit_event
      WHERE action = 'pilot.content.view' AND seq > ?1 ORDER BY seq`,
    mark,
  );
const kpis = (ctx: WsContext, of: TestPerson) => call(kpisEndpoints, 'API-371', ctx, { params: { personId: of.id } });
const feedback = (ctx: WsContext, of: TestPerson) => call(selfFeedbackEndpoints, 'API-382', ctx, { params: { personId: of.id } });
const both = async (who: TestPerson, of: TestPerson, now?: string) => {
  const options = now === undefined ? {} : { now: now as never };
  await kpis(await org.ctx(who, options), of);
  await feedback(await org.ctx(who, options), of);
};
/** The request an admin makes while viewing as `seen`: `actor` is the viewed person, `viewAs` names the admin. */
const viewingAs = async (admin: TestPerson, seen: TestPerson, now: string): Promise<WsContext> => ({
  ...(await org.ctx(seen, { now: now as never })),
  viewAs: { adminPersonId: admin.id, adminPersonRef: admin.ref, adminDisplayName: 'HR Admin A', startedAt: LATE as never, expiresAt: AFTER_MIDNIGHT as never },
});
const KPI_KINDS = ['pilot_kpi_description', 'pilot_kpi_note', 'pilot_kpi_rating'];
const ALL = [...KPI_KINDS, 'pilot_self_feedback'];
const events = (reader: TestPerson, subject: TestPerson, basis: string, kinds = ALL): Read[] => kinds.map((kind) => ({ actor: reader.ref, subject: subject.ref, kind, basis }));

describe('reading written content', () => {
  it('leaves no event for the person or their direct manager', async () => {
    await clear();
    await call(kpisEndpoints, 'API-370', await org.ctx(org.reportA1));
    await call(selfFeedbackEndpoints, 'API-380', await org.ctx(org.reportA1));
    await both(org.reportA1, org.reportA1);
    await both(org.managerA, org.reportA1);
    expect(await reads()).toEqual([]);
  });

  it('records a manager further up and an HR admin once per kind and IST day, and again the next day', async () => {
    await clear();
    await both(org.head, org.reportA1, LATE);
    await both(org.admin, org.reportA1, LATE);
    await both(org.head, org.reportA1, LATE);
    await both(org.admin, org.reportA1, LATE);
    const first = [...events(org.head, org.reportA1, 'chain'), ...events(org.admin, org.reportA1, 'admin')];
    expect(await reads()).toEqual(first);
    await both(org.admin, org.reportA1, AFTER_MIDNIGHT);
    expect(await reads()).toEqual([...first, ...events(org.admin, org.reportA1, 'admin')]);
  });

  it('records nothing when there is no written content to answer with', async () => {
    await clear();
    await both(org.admin, org.reportB1);
    expect(await reads()).toEqual([]);
  });

  it('records an admin viewing as the person, as the admin, though the person reading it would not be', async () => {
    await clear();
    await call(kpisEndpoints, 'API-370', await viewingAs(org.admin, org.reportA1, '2026-12-11T05:30:00.000Z'));
    await call(selfFeedbackEndpoints, 'API-380', await viewingAs(org.admin, org.reportA1, '2026-12-11T05:30:00.000Z'));
    expect(await reads()).toEqual(events(org.admin, org.reportA1, 'view_as'));
  });

  it('records an admin viewing as the direct manager', async () => {
    await clear();
    await kpis(await viewingAs(org.admin, org.managerA, '2026-12-12T05:30:00.000Z'), org.reportA1);
    await feedback(await viewingAs(org.admin, org.managerA, '2026-12-12T05:30:00.000Z'), org.reportA1);
    expect(await reads()).toEqual(events(org.admin, org.reportA1, 'view_as'));
  });
});
