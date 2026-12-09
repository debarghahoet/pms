// The workspace's foundation on a database as production starts (migrations only): the org helpers over
// reporting_line, role_grant, person and org_unit; API-340 and API-341; sealing with no data key yet; the audit
// event of a write and its change-log line; the settings migration 0004 inserts; and the test kit's organisation, made
// as production makes one, answering the same org endpoints. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import { WS_ORG_ENDPOINTS, type WsOrgMe, type WsPeopleList } from '@pms/contracts/api';
import { activity } from './activity.ts';
import { audit } from './audit.ts';
import { prepare, wsAll, wsWrite } from './db.ts';
import { endpoint } from './endpoint.ts';
import {
  activePeople,
  allReports,
  departmentOf,
  directReports,
  isActivePerson,
  isAdmin,
  isManagerOf,
  managerChain,
  managerOf,
  peopleByIds,
  relationTo,
  REPORTS_OF_ME_SQL,
} from './org.ts';
import { orgEndpoints } from './orgEndpoints.ts';
import { open, openJson, seal, sealJson } from './seal.ts';
import { gradeScale, questionSet, settingStmt } from './settings.ts';
import { addDepartment, addLine, addPerson, call, createTestOrg, ctxFor, NOW, rows, setupWorkspaceDb, type TestOrg, type TestPerson, TODAY } from './testkit.ts';

let tech: string;
let head: TestPerson; // the top
let lead: TestPerson; // reports to head
let manager: TestPerson; // reports to lead
let engineerA: TestPerson; // report to manager
let engineerB: TestPerson;
let peer: TestPerson; // reports to lead, beside manager
let admin: TestPerson; // HR, outside the chain
let exited: TestPerson; // still has an open line to manager
let moved: TestPerson; // reported to manager until last month, now to peer
let joiner: TestPerson; // reports to manager from tomorrow
let loopA: TestPerson;
let loopB: TestPerson;

beforeAll(async () => {
  await setupWorkspaceDb();
  tech = await addDepartment('Technology');
  const hr = await addDepartment('People Team');
  head = await addPerson('Tech Head A', { departmentId: tech, designation: 'Head of Technology' });
  lead = await addPerson('Tech Lead A', { departmentId: tech, managerId: head.id });
  manager = await addPerson('Tech Manager A', { departmentId: tech, designation: 'Engineering Manager', managerId: lead.id });
  engineerA = await addPerson('Tech Engineer A', { departmentId: tech, managerId: manager.id });
  engineerB = await addPerson('Tech Engineer B', { managerId: manager.id });
  peer = await addPerson('Tech Manager B', { departmentId: tech, managerId: lead.id });
  admin = await addPerson('HR Admin A', { departmentId: hr, admin: true });
  exited = await addPerson('Tech Engineer C', { status: 'exited', managerId: manager.id });
  moved = await addPerson('Tech Engineer D');
  await addLine(moved.id, manager.id, { validFrom: '2025-01-01', validTo: '2026-11-01' });
  await addLine(moved.id, peer.id, { validFrom: '2026-11-01' });
  joiner = await addPerson('Tech Engineer E');
  await addLine(joiner.id, manager.id, { validFrom: '2026-12-10' });
  await addLine(engineerA.id, peer.id, { kind: 'dotted' }); // a dotted line gives nothing
  loopA = await addPerson('Loop Person A');
  loopB = await addPerson('Loop Person B', { managerId: loopA.id });
  await addLine(loopA.id, loopB.id);
});

describe('org helpers', () => {
  it('walks the manager chain, nearest first', async () => {
    const ctx = await ctxFor(engineerA);
    expect(await managerChain(ctx, engineerA.id)).toEqual([manager.id, lead.id, head.id]);
    expect(await managerOf(ctx, engineerA.id)).toBe(manager.id);
    expect(await managerChain(ctx, head.id)).toEqual([]);
    expect(await managerOf(ctx, head.id)).toBeNull();
    expect(ctx.budget.usage().q).toBe(4); // one query each
  });

  it("lists direct reports by name: active people on a primary line in force today", async () => {
    const ctx = await ctxFor(manager);
    // not the exited engineer, the one who moved away last month, tomorrow's joiner, or a dotted line
    expect(await directReports(ctx, manager.id)).toEqual([engineerA.id, engineerB.id]);
    expect(await directReports(ctx, peer.id)).toEqual([moved.id]);
    expect(await directReports(ctx, engineerA.id)).toEqual([]);
  });

  it('lists everyone below, nearest first', async () => {
    const ctx = await ctxFor(lead);
    const below = await allReports(ctx, lead.id);
    expect(below.slice(0, 2).sort()).toEqual([manager.id, peer.id].sort());
    expect(below.slice(2).sort()).toEqual([engineerA.id, engineerB.id, moved.id].sort());
    expect(await allReports(ctx, head.id)).toHaveLength(6);
    expect(await allReports(ctx, engineerB.id)).toEqual([]);
  });

  it('says who manages whom, directly or up the chain, and nobody else', async () => {
    const ctx = await ctxFor(admin);
    expect(await isManagerOf(ctx, manager.id, engineerA.id)).toBe(true);
    expect(await isManagerOf(ctx, head.id, engineerA.id)).toBe(true);
    expect(await isManagerOf(ctx, engineerA.id, manager.id)).toBe(false);
    expect(await isManagerOf(ctx, peer.id, engineerA.id)).toBe(false); // a peer of their manager, and a dotted line
    expect(await isManagerOf(ctx, manager.id, moved.id)).toBe(false); // the line ended
    expect(await isManagerOf(ctx, peer.id, moved.id)).toBe(true);
    expect(await isManagerOf(ctx, manager.id, joiner.id)).toBe(false); // not until tomorrow
    expect(await isManagerOf(ctx, manager.id, manager.id)).toBe(false);
  });

  it("follows a manager change, made on the line's first day by voiding or later by closing (docs/dev/workspace.md)", async () => {
    const ctx = await ctxFor(admin);
    const starter = await addPerson('Product Member A');
    const first = await addLine(starter.id, manager.id, { validFrom: TODAY });
    expect(await managerOf(ctx, starter.id)).toBe(manager.id);
    // A line can't end on the day it began (valid_to > valid_from), so the same day's change voids it.
    await expect(rows('UPDATE reporting_line SET valid_to = ?2 WHERE id = ?1', first, TODAY)).rejects.toThrow(/reporting_line_order/);
    await rows('UPDATE reporting_line SET voided_at = ?2 WHERE id = ?1', first, ctx.now);
    await addLine(starter.id, peer.id, { validFrom: TODAY });
    expect(await managerOf(ctx, starter.id)).toBe(peer.id);
    expect(await isManagerOf(ctx, manager.id, starter.id)).toBe(false);
    // An older line is closed today, and the new one starts today.
    const old = await rows<{ id: string }>(`SELECT id FROM reporting_line WHERE person_id = ?1 AND manager_person_id = ?2 AND kind = 'primary'`, engineerB.id, manager.id);
    await rows('UPDATE reporting_line SET valid_to = ?2 WHERE id = ?1', old[0]?.id, TODAY);
    await addLine(engineerB.id, peer.id, { validFrom: TODAY });
    expect(await managerOf(ctx, engineerB.id)).toBe(peer.id);
    expect(await directReports(ctx, manager.id)).toEqual([engineerA.id]);
    // put it back for the tests below
    const moved2 = await rows<{ id: string }>(`SELECT id FROM reporting_line WHERE person_id = ?1 AND manager_person_id = ?2`, engineerB.id, peer.id);
    await rows('UPDATE reporting_line SET voided_at = ?2 WHERE id = ?1', moved2[0]?.id, ctx.now);
    await rows('UPDATE person SET status = ?2, exited_on = ?3, version = version + 1 WHERE id = ?1', starter.id, 'exited', TODAY);
    await addLine(engineerB.id, manager.id, { validFrom: TODAY });
    expect(await directReports(ctx, manager.id)).toEqual([engineerA.id, engineerB.id]);
  });

  it('ends on a loop in the data', async () => {
    const ctx = await ctxFor(loopA);
    expect(await managerChain(ctx, loopA.id)).toEqual([loopB.id]);
    expect(await allReports(ctx, loopA.id)).toEqual([loopB.id]);
    expect(await isManagerOf(ctx, loopA.id, loopB.id)).toBe(true);
    expect(await isManagerOf(ctx, loopB.id, loopA.id)).toBe(true);
  });

  it('reads the hr_admin grant for anyone, and the session for the actor', async () => {
    const ctx = await ctxFor(admin);
    expect(ctx.actor.isAdmin).toBe(true);
    expect(await isAdmin(ctx, admin.id)).toBe(true);
    expect(await isAdmin(ctx, manager.id)).toBe(false);
    expect((await ctxFor(manager)).actor.isAdmin).toBe(false);
    // a grant that ended yesterday, or was suspended, is no admin
    await rows(`UPDATE role_grant SET valid_to = '2026-12-08', version = version + 1 WHERE person_id = ?1`, admin.id);
    expect(await isAdmin(ctx, admin.id)).toBe(false);
    await rows(`UPDATE role_grant SET valid_to = NULL, version = version + 1 WHERE person_id = ?1`, admin.id);
    expect(await isAdmin(ctx, admin.id)).toBe(true);
  });

  it("gives the actor's basis towards a person", async () => {
    expect(await relationTo(await ctxFor(engineerA), engineerA.id)).toEqual({ self: true, manager: false, admin: false, any: true });
    expect(await relationTo(await ctxFor(lead), engineerA.id)).toEqual({ self: false, manager: true, admin: false, any: true });
    expect(await relationTo(await ctxFor(admin), engineerA.id)).toEqual({ self: false, manager: false, admin: true, any: true });
    expect(await relationTo(await ctxFor(peer), engineerA.id)).toEqual({ self: false, manager: false, admin: false, any: false });
    expect(await relationTo(await ctxFor(engineerA), manager.id)).toEqual({ self: false, manager: false, admin: false, any: false });
  });

  it('reads departments and people cards', async () => {
    const ctx = await ctxFor(engineerA);
    expect(await departmentOf(ctx, engineerA.id)).toEqual({ id: tech, name: 'Technology' });
    expect(await departmentOf(ctx, engineerB.id)).toBeNull();
    const cards = await peopleByIds(ctx, [manager.id, engineerB.id, exited.id, manager.id, '00000000-0000-4000-8000-000000000000']);
    expect([...cards.keys()].sort()).toEqual([manager.id, engineerB.id, exited.id].sort());
    expect(cards.get(manager.id)).toEqual({ id: manager.id, displayName: 'Tech Manager A', designation: 'Engineering Manager', department: { id: tech, name: 'Technology' } });
    expect(cards.get(engineerB.id)).toEqual({ id: engineerB.id, displayName: 'Tech Engineer B', designation: null, department: null });
    expect(await isActivePerson(ctx, engineerA.id)).toBe(true);
    expect(await isActivePerson(ctx, exited.id)).toBe(false);
  });

  it('finds active people by the start of a word of the name or of the address', async () => {
    const ctx = await ctxFor(engineerA);
    const names = async (q?: string) => (await activePeople(ctx, { q })).map((p) => p.displayName);
    expect(await names('tech eng')).toEqual(['Tech Engineer A', 'Tech Engineer B', 'Tech Engineer D', 'Tech Engineer E']); // not the exited C
    expect(await names('manager')).toEqual(['Tech Manager A', 'Tech Manager B']);
    expect(await names('anager')).toEqual([]); // the start of a word, not any substring
    expect(await names('hr.admin')).toEqual(['HR Admin A']); // the address
    expect(await names('%')).toEqual([]); // a wildcard is a character
    expect(await names('_')).toEqual([]);
    expect(await names()).toHaveLength(11); // everyone but the exited engineer
    expect(await activePeople(ctx, { limit: 3 })).toHaveLength(3);
    await rows('UPDATE person SET suspended = 1, version = version + 1 WHERE id = ?1', loopB.id);
    expect(await names('loop')).toEqual(['Loop Person A']);
    await rows('UPDATE person SET suspended = 0, version = version + 1 WHERE id = ?1', loopB.id);
  });

  it("offers a module's own SQL the people below the actor", async () => {
    const ctx = await ctxFor(lead);
    const found = await wsAll<{ display_name: string }>(ctx, `SELECT p.display_name FROM person p WHERE p.id IN ${REPORTS_OF_ME_SQL} ORDER BY p.display_name`, {
      me: lead.id,
      today: TODAY,
    });
    expect(found.map((r) => r.display_name)).toEqual(['Tech Engineer A', 'Tech Engineer B', 'Tech Engineer D', 'Tech Manager A', 'Tech Manager B']);
  });
});

describe('API-340 GET /api/v1/org/me', () => {
  it("answers a manager with their card, their manager and their direct reports", async () => {
    const me = await call<WsOrgMe>(orgEndpoints, 'API-340', await ctxFor(manager));
    expect(me.me).toEqual({ id: manager.id, displayName: 'Tech Manager A', designation: 'Engineering Manager', department: { id: tech, name: 'Technology' } });
    expect(me.manager?.id).toBe(lead.id);
    expect(me.directReports.map((p) => p.displayName)).toEqual(['Tech Engineer A', 'Tech Engineer B']);
    expect(me).toMatchObject({ isAdmin: false, isManager: true });
  });

  it('answers the person at the top, an admin and someone with nobody below, in one query', async () => {
    expect(await call<WsOrgMe>(orgEndpoints, 'API-340', await ctxFor(head))).toMatchObject({ manager: null, isManager: true, isAdmin: false });
    const ctx = await ctxFor(admin);
    expect(await call<WsOrgMe>(orgEndpoints, 'API-340', ctx)).toMatchObject({ manager: null, directReports: [], isManager: false, isAdmin: true });
    expect(ctx.budget.usage().q).toBe(1);
    expect(await call<WsOrgMe>(orgEndpoints, 'API-340', await ctxFor(engineerB))).toMatchObject({ directReports: [], isManager: false });
  });

  it('answers NOT_FOUND for a session whose person is gone', async () => {
    await expect(call(orgEndpoints, 'API-340', await ctxFor('00000000-0000-4000-8000-000000000001'))).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('API-341 GET /api/v1/org/people', () => {
  it('lists active people for a picker, by name, at most 50, to anyone signed in', async () => {
    const all = await call<WsPeopleList>(orgEndpoints, 'API-341', await ctxFor(engineerB));
    expect(all.items).toHaveLength(11);
    expect(all.items.map((p) => p.displayName)).toEqual([...all.items.map((p) => p.displayName)].sort());
    const some = await call<WsPeopleList>(orgEndpoints, 'API-341', await ctxFor(engineerB), { query: { q: ' tech lead ' } });
    expect(some.items).toEqual([{ id: lead.id, displayName: 'Tech Lead A', designation: null, department: { id: tech, name: 'Technology' } }]);
  });

  it('refuses a query the contract does not describe', async () => {
    await expect(call(orgEndpoints, 'API-341', await ctxFor(engineerB), { query: { q: 'x'.repeat(81) } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(call(orgEndpoints, 'API-341', await ctxFor(engineerB), { query: { limit: '500' } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('sealing', () => {
  const at = { table: 'ws_meeting_note', column: 'body_ct', rowId: '5f0c1c57-3f0e-4c57-9a3e-2b1f0c9d7e10' };

  it('creates the data key on the first seal of an empty database, and opens what it sealed', async () => {
    expect(await rows('SELECT key_id FROM data_key')).toEqual([]);
    const ctx = await ctxFor(manager, { content: true });
    const sealed = await seal(ctx, 'Agreed to review the release plan on Friday.', at);
    expect(sealed).toMatch(/^v1\.dk2026\./);
    expect(sealed).not.toContain('release plan');
    expect(await rows('SELECT key_id, state FROM data_key')).toEqual([{ key_id: 'dk2026', state: 'active' }]);
    expect(await open(await ctxFor(engineerA, { content: true }), sealed, at)).toBe('Agreed to review the release plan on Friday.');
    const json = await sealJson(ctx, [{ questionId: 'delivers', rating: 4, text: null }], { ...at, column: 'answers_ct' });
    expect(await openJson(ctx, json, { ...at, column: 'answers_ct' })).toEqual([{ questionId: 'delivers', rating: 4, text: null }]);
  });

  it('opens only for the row and column it was sealed for', async () => {
    const ctx = await ctxFor(manager, { content: true });
    const sealed = await seal(ctx, 'private', at);
    await expect(open(ctx, sealed, { ...at, rowId: '5f0c1c57-3f0e-4c57-9a3e-2b1f0c9d7e11' })).rejects.toMatchObject({ code: 'INTERNAL' });
    await expect(open(ctx, sealed, { ...at, column: 'text_ct' })).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('gives the keys only to an endpoint declared with content', async () => {
    const sealing = (content: boolean) => [
      endpoint(WS_ORG_ENDPOINTS['API-341'], async (ctx) => ({ items: (await seal(ctx, 'x', at)) === '' ? [] : [] }), { content }),
    ];
    await expect(call(sealing(false), 'API-341', await ctxFor(manager, { content: true }))).rejects.toMatchObject({
      code: 'INTERNAL',
      reason: 'ws_content_keys_not_requested',
    });
    expect(await call(sealing(true), 'API-341', await ctxFor(manager))).toEqual({ items: [] });
  });
});

describe('writes, audit and settings', () => {
  it('commits a change with its audit event, which names fields and never content', async () => {
    const ctx = await ctxFor(manager);
    const id = '8c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO ws_target (id, subject_person_id, metric_name, unit, direction, aggregation, cadence, period_label, period_from, period_to,
             target_value, set_by_person_id, created_at, updated_at)
           VALUES (:id, :subject, 'Qualified leads', 'number', 'higher', 'sum', 'daily', 'December 2026', '2026-12-01', '2026-12-31', 120000, :by, :at, :at)`,
          { id, subject: engineerA.id, by: manager.id, at: ctx.now },
        ),
      ],
      { audit: audit(ctx, { action: 'target.write', resource: 'ws_target', ids: [id], subjectPersonId: engineerA.id, basis: 'manager', fields: ['target_value'] }) },
    );
    expect(await rows('SELECT state, target_value FROM ws_target WHERE id = ?1', id)).toEqual([{ state: 'active', target_value: 120000 }]);
    const events = await rows<Record<string, unknown>>(`SELECT actor_type, actor_person_ref, action, resource_type, resource_ids_json, basis, details_json, request_id,
        (SELECT r.person_id FROM person_ref r WHERE r.ref = e.subject_person_ref) AS subject FROM audit_event e WHERE action = 'target.write'`);
    expect(events).toEqual([
      {
        actor_type: 'person',
        actor_person_ref: manager.ref,
        action: 'target.write',
        resource_type: 'ws_target',
        resource_ids_json: JSON.stringify([id]),
        basis: 'manager',
        details_json: JSON.stringify({ fields: ['target_value'] }),
        request_id: ctx.request.requestId,
        subject: engineerA.id,
      },
    ]);
  });

  it('rolls the change back when a statement fails, as CONFLICT_DUPLICATE for a UNIQUE clash', async () => {
    const ctx = await ctxFor(manager);
    const entry = (id: string) =>
      prepare(
        ctx.db,
        `INSERT INTO ws_target_entry (id, target_id, entry_on, value, entered_by_person_id, created_at, updated_at)
         VALUES (:id, '8c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', '2026-12-09', 4000, :by, :at, :at)`,
        { id, by: engineerA.id, at: ctx.now },
      );
    await expect(wsWrite(ctx, [entry('11111111-1111-4111-8111-111111111111'), entry('22222222-2222-4222-8222-222222222222')])).rejects.toMatchObject({
      code: 'CONFLICT_DUPLICATE',
    });
    expect(await rows('SELECT id FROM ws_target_entry')).toEqual([]);
  });

  it('adds a change-log line with its change, by the actor at the request instant, and cuts a long summary', async () => {
    const ctx = await ctxFor(manager);
    const objective = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
    await wsWrite(
      ctx,
      [
        activity(ctx, { entityKind: 'objective', entityId: objective, action: 'created', summary: 'Created the objective' }),
        activity(ctx, { entityKind: 'objective', entityId: objective, action: 'status_changed', summary: 'é'.repeat(400) }),
      ],
      { audit: audit(ctx, { action: 'objective.write', resource: 'ws_objective', ids: [objective] }) },
    );
    const lines = await rows<{ action: string; summary: string; actor_person_id: string; created_at: string }>(
      'SELECT action, summary, actor_person_id, created_at FROM ws_activity WHERE entity_kind = ?1 AND entity_id = ?2 ORDER BY action',
      'objective',
      objective,
    );
    expect(lines.map((l) => l.action)).toEqual(['created', 'status_changed']);
    expect(lines[0]).toEqual({ action: 'created', summary: 'Created the objective', actor_person_id: manager.id, created_at: NOW });
    expect(lines[1]?.summary).toBe('é'.repeat(300));
    expect(() => activity(ctx, { entityKind: 'objective', entityId: objective, action: '', summary: '' })).toThrow(/action/);
  });

  it("reads migration 0004's defaults, and replaces one", async () => {
    const ctx = await ctxFor(admin);
    const scale = await gradeScale(ctx);
    expect(scale.map((g) => g.key)).toEqual(['outstanding', 'exceeds', 'meets', 'partially_meets', 'needs_improvement']);
    expect(scale.map((g) => g.band)).toEqual(['high', 'high', 'medium', 'low', 'low']);
    expect(scale.map((g) => g.expectedShare)).toEqual([10, 20, 50, 15, 5]); // whole percents, 100 in all
    const feedback = await questionSet(ctx, 'feedback_questions');
    expect(feedback.map((q) => q.kind)).toEqual(['rating', 'rating', 'rating', 'rating', 'text', 'text']);
    expect(await questionSet(ctx, 'review_questions')).toHaveLength(4);
    await wsWrite(ctx, [settingStmt(ctx, 'grade_scale', scale.slice(0, 3))], { audit: audit(ctx, { action: 'workspace.setting', resource: 'ws_setting', ids: ['grade_scale'] }) });
    expect(await gradeScale(ctx)).toHaveLength(3);
    expect(await rows('SELECT updated_by_person_id FROM ws_setting WHERE key = ?1', 'grade_scale')).toEqual([{ updated_by_person_id: admin.id }]);
  });
});

describe('the test organisation, made as production makes one (createTestOrg)', () => {
  let org: TestOrg;

  beforeAll(async () => {
    org = await createTestOrg();
  });

  it('gives each person their place: the head above both managers, and the reports under theirs', async () => {
    const ctx = await org.ctx(org.admin);
    expect(await managerChain(ctx, org.reportA1.id)).toEqual([org.managerA.id, org.head.id]);
    expect(await managerChain(ctx, org.reportB1.id)).toEqual([org.managerB.id, org.head.id]);
    expect(await managerOf(ctx, org.head.id)).toBeNull();
    expect(await isManagerOf(ctx, org.head.id, org.reportA2.id)).toBe(true);
    expect(await isManagerOf(ctx, org.managerB.id, org.reportA1.id)).toBe(false);
    expect(await departmentOf(ctx, org.reportB1.id)).toEqual({ id: org.departments.b, name: 'Department B' });
    expect(await isAdmin(ctx, org.admin.id)).toBe(true);
    expect(await isAdmin(ctx, org.head.id)).toBe(false);
  });

  it('answers API-340 for a manager, the head, a report and the admin', async () => {
    const managerA = await call<WsOrgMe>(orgEndpoints, 'API-340', await org.ctx(org.managerA));
    expect(managerA.me).toEqual({ id: org.managerA.id, displayName: 'Manager A', designation: 'Manager', department: { id: org.departments.a, name: 'Department A' } });
    expect(managerA.manager?.displayName).toBe('Department Head A');
    expect(managerA.directReports.map((p) => p.displayName)).toEqual(['Report A1', 'Report A2']);
    expect(managerA).toMatchObject({ isAdmin: false, isManager: true });

    const head = await call<WsOrgMe>(orgEndpoints, 'API-340', await org.ctx(org.head));
    expect(head.directReports.map((p) => p.displayName)).toEqual(['Manager A', 'Manager B']);
    expect(head).toMatchObject({ manager: null, isAdmin: false, isManager: true });

    const report = await call<WsOrgMe>(orgEndpoints, 'API-340', await org.ctx(org.reportB1));
    expect(report).toMatchObject({ manager: { id: org.managerB.id }, directReports: [], isAdmin: false, isManager: false });

    const admin = await call<WsOrgMe>(orgEndpoints, 'API-340', await org.ctx(org.admin));
    expect(admin).toMatchObject({ me: { displayName: 'HR Admin A', department: null }, manager: null, directReports: [], isAdmin: true, isManager: false });
  });

  it('finds them through API-341, the people picker', async () => {
    const found = await call<WsPeopleList>(orgEndpoints, 'API-341', await org.ctx(org.reportA1), { query: { q: 'report' } });
    expect(found.items.map((p) => p.displayName)).toEqual(['Report A1', 'Report A2', 'Report B1']);
    const byAddress = await call<WsPeopleList>(orgEndpoints, 'API-341', await org.ctx(org.reportA1), { query: { q: 'hr.admin.a@' } });
    expect(byAddress.items.map((p) => p.id)).toEqual([org.admin.id]);
  });

  it('builds a context with the test content keys, at the fixed instant, for a person or an id', async () => {
    const ctx = await org.ctx(org.managerA.id);
    expect(ctx).toMatchObject({ now: NOW, today: TODAY, actor: { personId: org.managerA.id, isAdmin: false, personRef: org.managerA.ref } });
    const at = { table: 'ws_meeting_note', column: 'body_ct', rowId: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d' };
    expect(await open(ctx, await seal(ctx, 'A note for the test.', at), at)).toBe('A note for the test.');
    expect((await org.ctx(org.admin)).actor.isAdmin).toBe(true);
  });
});
