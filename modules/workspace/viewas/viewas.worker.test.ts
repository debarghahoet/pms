// API-347 and API-348 as handlers (docs/dev/workspace.md), on a database as production starts: the people are made by
// the bootstrap admin with provisionPerson. The central refusal of writes and the principal's swap are tested over
// HTTP in apps/pms-web/src/routes/viewas.worker.test.ts.
import { beforeAll, describe, expect, it } from 'vitest';
import { addPerson, call, createTestOrg, rows, type TestOrg, withRivalBeforeWrite } from '../core/testkit.ts';
import type { WsContext } from '../core/index.ts';
import { viewAsEndpoints } from './endpoints.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const HASH = 'a'.repeat(64);
const REASON = 'Checking what this person sees';
/** The request as the adapter makes it: the admin's own session hash in the audit context. */
const asSession = (ctx: WsContext, hash = HASH): WsContext => ({ ...ctx, request: { ...ctx.request, sessionIdHash: hash } });

describe('API-347 start', () => {
  it('refuses a manager, and a person with no admin role, before looking at the target', async () => {
    const ctx = asSession(await org.ctx(org.managerA));
    await expect(call(viewAsEndpoints, 'API-347', ctx, { body: { personId: org.reportA1.id, reason: REASON } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await rows('SELECT 1 FROM ws_view_as')).toEqual([]);
  });

  it('records the viewing for the admin\'s own session, 30 minutes, and audits it as the admin', async () => {
    const ctx = asSession(await org.ctx(org.admin), 'b'.repeat(64));
    const out = await call<{ startedAt: string; expiresAt: string }>(viewAsEndpoints, 'API-347', ctx, { body: { personId: org.reportA1.id, reason: REASON } });
    expect(Date.parse(out.expiresAt) - Date.parse(out.startedAt)).toBe(30 * 60_000);
    expect(await rows('SELECT admin_person_id, target_person_id, reason, ended_at FROM ws_view_as WHERE session_id_hash = ?1', 'b'.repeat(64))).toEqual([
      { admin_person_id: org.admin.id, target_person_id: org.reportA1.id, reason: REASON, ended_at: null },
    ]);
    expect(await rows(`SELECT actor_person_ref AS actor, subject_person_ref AS subject, basis FROM audit_event WHERE action = 'admin.view_as_start'`)).toEqual([
      { actor: org.admin.ref, subject: org.reportA1.ref, basis: 'hr_admin' },
    ]);
  });

  it('refuses a start made while already viewing, whoever the viewed person is', async () => {
    const viewing = { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' };
    for (const person of [org.managerA, org.admin]) {
      const ctx = { ...asSession(await org.ctx(person)), viewAs: viewing } as WsContext;
      await expect(call(viewAsEndpoints, 'API-347', ctx, { body: { personId: org.reportB1.id, reason: REASON } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
  });

  it('refuses viewing as oneself, a stranger, or someone who has left', async () => {
    const ctx = asSession(await org.ctx(org.admin), 'c'.repeat(64));
    const gone = await addPerson('Tech Engineer Z', { status: 'exited' });
    for (const personId of [org.admin.id, '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b', gone.id]) {
      await expect(call(viewAsEndpoints, 'API-347', ctx, { body: { personId, reason: REASON } })).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
        details: { fields: ['personId'] },
      });
    }
  });

  it('keeps the contract: a reason of 5 to 300 characters', async () => {
    const ctx = asSession(await org.ctx(org.admin), 'd'.repeat(64));
    for (const reason of ['', 'why', 'x'.repeat(301)]) {
      await expect(call(viewAsEndpoints, 'API-347', ctx, { body: { personId: org.reportA1.id, reason } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }
  });
});

describe('API-348 stop', () => {
  it('ends the viewing and audits it as the admin, though the actor is the viewed person', async () => {
    const hash = 'e'.repeat(64);
    const admin = asSession(await org.ctx(org.admin), hash);
    await call(viewAsEndpoints, 'API-347', admin, { body: { personId: org.reportB1.id, reason: REASON } });
    const viewing = { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' };
    const ctx = { ...asSession(await org.ctx(org.reportB1), hash), viewAs: viewing } as WsContext;
    expect(await call(viewAsEndpoints, 'API-348', ctx)).toEqual({ stopped: true });
    expect((await rows<{ ended_at: string | null }>('SELECT ended_at FROM ws_view_as WHERE session_id_hash = ?1', hash))[0]?.ended_at).not.toBeNull();
    expect(await rows(`SELECT actor_person_ref AS actor, subject_person_ref AS subject FROM audit_event WHERE action = 'admin.view_as_stop'`)).toEqual([
      { actor: org.admin.ref, subject: org.reportB1.ref },
    ]);
  });

  it('does nothing when there is nothing to stop', async () => {
    expect(await call(viewAsEndpoints, 'API-348', asSession(await org.ctx(org.admin), 'f'.repeat(64)))).toEqual({ stopped: false });
  });
});

describe('API-348 stop, twice at the same moment', () => {
  it('ends the viewing once and records one stop', async () => {
    const hash = '9'.repeat(64);
    await call(viewAsEndpoints, 'API-347', asSession(await org.ctx(org.admin), hash), { body: { personId: org.reportA1.id, reason: REASON } });
    const viewing = { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' };
    const stop = async () => ({ ...asSession(await org.ctx(org.reportA1), hash), viewAs: viewing }) as WsContext;
    const ctx = withRivalBeforeWrite(await stop(), async () => call(viewAsEndpoints, 'API-348', await stop()));
    expect(await call(viewAsEndpoints, 'API-348', ctx)).toEqual({ stopped: true });
    const stops = await rows<{ resource_ids_json: string }>(`SELECT resource_ids_json FROM audit_event WHERE action = 'admin.view_as_stop'`);
    expect(stops.filter((e) => e.resource_ids_json.includes(hash))).toHaveLength(1);
  });
});
