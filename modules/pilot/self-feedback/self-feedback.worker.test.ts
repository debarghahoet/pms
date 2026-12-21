// Self feedback at handler level, on a migrations-only database (docs/dev/pilot.md): who may ask, withdraw, answer and
// reply, the one-open-request rule, what is read-only once submitted, who may read it, and that no text is stored plain.
import { env } from 'cloudflare:test';
import type { PilotSelfFeedbackMine, PilotSelfFeedbackPerson, PilotSelfFeedbackWritten } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { addPerson, call, createTestOrg, rows, type TestOrg, type TestPerson, withRivalBeforeWrite } from '../../workspace/core/testkit.ts';
import { selfFeedbackEndpoints as table } from './endpoints.ts';

let org: TestOrg;
let outsider: TestPerson;

beforeAll(async () => {
  org = await createTestOrg();
  outsider = await addPerson('Outsider X', { departmentId: org.departments.b });
});

type Input = { params?: Record<string, string>; body?: unknown };
const run = async <T>(who: TestPerson, id: string, input: Input = {}): Promise<T> => call<T>(table, id, await org.ctx(who), input);
const mine = (who: TestPerson) => run<PilotSelfFeedbackMine>(who, 'API-380');
const about = (who: TestPerson, person: TestPerson) => run<PilotSelfFeedbackPerson>(who, 'API-382', { params: { personId: person.id } });
const ask = (who: TestPerson, person: TestPerson, note?: string) =>
  run<PilotSelfFeedbackWritten>(who, 'API-383', { body: { personId: person.id, ...(note === undefined ? {} : { note }) } });
const withdraw = (who: TestPerson, id: string) => run<PilotSelfFeedbackWritten>(who, 'API-384', { params: { id } });
const reply = (who: TestPerson, id: string, comment: string) => run<PilotSelfFeedbackWritten>(who, 'API-385', { params: { id }, body: { comment } });
const answers = { wentWell: 'Shipped the retry service', hard: 'Unclear ownership of the alerts', grow: 'Writing design notes earlier' };
const submit = (who: TestPerson, extra: { requestId?: string } = {}) =>
  run<PilotSelfFeedbackWritten>(who, 'API-381', { body: { answers, ...(extra.requestId === undefined ? {} : { requestId: extra.requestId }) } });

describe('asking', () => {
  it('lets the direct manager ask, with a note, and shows it to the person until they answer', async () => {
    const made = await ask(org.managerA, org.reportA1, 'Before our next one to one, please');
    expect(made.version).toBe(1);
    const open = (await mine(org.reportA1)).open;
    expect(open).toMatchObject({ id: made.id, state: 'requested', requestNote: 'Before our next one to one, please', requestedBy: { id: org.managerA.id, displayName: 'Manager A' }, answers: null, reply: null });
    expect((await mine(org.reportA1)).items).toEqual([]);
    // the other report has nothing open
    expect((await mine(org.reportA2)).open).toBeNull();
  });

  it('answers a second ask while one is open with 409 and its own reason, from the manager or the check alike', async () => {
    await expect(ask(org.managerA, org.reportA1)).rejects.toMatchObject({ code: 'CONFLICT_STATE', status: 409, details: { reason: 'request_open' } });
    expect((await about(org.managerA, org.reportA1)).canAsk).toBe(false);
  });

  it('holds two asks at the same moment to one open request', async () => {
    const ctx = withRivalBeforeWrite(await org.ctx(org.managerA), async () => {
      await ask(org.managerA, org.reportA2);
    });
    await expect(call(table, 'API-383', ctx, { body: { personId: org.reportA2.id } })).rejects.toMatchObject({ code: 'CONFLICT_STATE', details: { reason: 'request_open' } });
    expect(await rows(`SELECT id FROM pilot_self_feedback WHERE person_id = ?1 AND state = 'requested'`, org.reportA2.id)).toHaveLength(1);
    // leave it as it was: the withdrawn request is cancelled, and a new one can be made
    const open = (await mine(org.reportA2)).open;
    await withdraw(org.managerA, open!.id);
  });

  it('refuses anyone who is not the direct manager: the chain and an admin may see, so FORBIDDEN; a stranger gets NOT_FOUND', async () => {
    await withdrawOpen(org.reportB1);
    await expect(ask(org.head, org.reportB1)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ask(org.admin, org.reportB1)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ask(org.reportB1, org.reportB1)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(ask(org.managerA, org.reportB1)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(ask(org.reportA2, org.reportA1)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await rows(`SELECT id FROM pilot_self_feedback WHERE person_id = ?1`, org.reportB1.id)).toEqual([]);
  });

  it('refuses a person who has left, as if there were no such person', async () => {
    const gone = await addPerson('Leaver L', { managerId: org.managerA.id, status: 'exited' });
    await expect(ask(org.managerA, gone)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('keeps the note to 500 characters, and stores an empty one as none', async () => {
    await expect(ask(org.managerB, org.reportB1, 'x'.repeat(501))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const made = await ask(org.managerB, org.reportB1, '   ');
    expect((await mine(org.reportB1)).open).toMatchObject({ id: made.id, requestNote: null });
    await withdraw(org.managerB, made.id);
  });
});

async function withdrawOpen(person: TestPerson): Promise<void> {
  const [open] = await rows<{ id: string; requested_by: string }>(`SELECT id, requested_by FROM pilot_self_feedback WHERE person_id = ?1 AND state = 'requested'`, person.id);
  if (open !== undefined) await rows(`UPDATE pilot_self_feedback SET state = 'cancelled', version = version + 1 WHERE id = ?1`, open.id);
}

describe('withdrawing', () => {
  it('lets the asker withdraw an open request, which then shows to nobody, and lets a new one be made', async () => {
    const made = await ask(org.managerB, org.reportB1, 'Please');
    await expect(withdraw(org.head, made.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(withdraw(org.reportB1, made.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(withdraw(outsider, made.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const done = await withdraw(org.managerB, made.id);
    expect(done).toMatchObject({ id: made.id, version: 2 });
    expect((await mine(org.reportB1)).open).toBeNull();
    expect((await about(org.managerB, org.reportB1)).open).toBeNull();
    expect(await rows(`SELECT state FROM pilot_self_feedback WHERE id = ?1`, made.id)).toEqual([{ state: 'cancelled' }]);
    await expect(withdraw(org.managerB, made.id)).rejects.toMatchObject({ code: 'CONFLICT_STATE', details: { reason: 'request_closed' } });
    const again = await ask(org.managerB, org.reportB1);
    expect(again.id).not.toBe(made.id);
    await withdraw(org.managerB, again.id);
  });

  it('answers NOT_FOUND for an id that does not exist', async () => {
    await expect(withdraw(org.managerB, '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('answering', () => {
  it('lets the person answer the open request: it becomes read-only, in their list and the manager’s', async () => {
    const [open] = [(await mine(org.reportA1)).open!];
    await expect(submit(org.reportA2, { requestId: open.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(submit(org.managerA, { requestId: open.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const done = await submit(org.reportA1, { requestId: open.id });
    expect(done).toEqual({ id: open.id, version: 2 });
    const after = await mine(org.reportA1);
    expect(after.open).toBeNull();
    expect(after.items).toHaveLength(1);
    expect(after.items[0]).toMatchObject({ id: open.id, state: 'submitted', answers, requestedBy: { displayName: 'Manager A' }, requestNote: 'Before our next one to one, please', reply: null });
    // read-only: answering again, or answering a withdrawn request, is refused and changes nothing
    await expect(submit(org.reportA1, { requestId: open.id })).rejects.toMatchObject({ code: 'CONFLICT_STATE', details: { reason: 'request_closed' } });
  });

  it('refuses an answer to a request withdrawn while the person had it open', async () => {
    const made = await ask(org.managerA, org.reportA2);
    const ctx = withRivalBeforeWrite(await org.ctx(org.reportA2), async () => {
      await withdraw(org.managerA, made.id);
    });
    await expect(call(table, 'API-381', ctx, { body: { requestId: made.id, answers } })).rejects.toMatchObject({ code: 'CONFLICT_STATE', details: { reason: 'request_closed' } });
    expect((await mine(org.reportA2)).items).toEqual([]);
  });

  it('lets the person give self feedback at any time, without a request, and leaves an open request open', async () => {
    const made = await ask(org.managerA, org.reportA2, 'When you can');
    const given = await submit(org.reportA2);
    expect(given.version).toBe(1);
    const after = await mine(org.reportA2);
    expect(after.open?.id).toBe(made.id);
    expect(after.items).toMatchObject([{ id: given.id, state: 'submitted', requestedBy: null, requestNote: null, requestedAt: null }]);
    await withdraw(org.managerA, made.id);
  });

  it('lists the newest first', async () => {
    // a day later: the clock is fixed, so two in one instant would tie
    const later = await org.ctx(org.reportA1, { now: '2026-12-10T05:30:00.000Z' as never });
    const second = await call<PilotSelfFeedbackWritten>(table, 'API-381', later, { body: { answers } });
    const items = (await mine(org.reportA1)).items;
    expect(items).toHaveLength(2);
    expect(items[0]?.id).toBe(second.id);
  });

  it("wants three answers of 1 to 2000 characters, and keeps no level of the person's", async () => {
    const body = (patch: object) => ({ body: { answers, ...patch } });
    await expect(run(org.reportA1, 'API-381', body({ answers: { ...answers, hard: '  ' } }))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(run(org.reportA1, 'API-381', body({ answers: { ...answers, grow: 'y'.repeat(2001) } }))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(run(org.reportA1, 'API-381', body({ answers: { wentWell: 'a', hard: 'b' } }))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    for (const level of [0, 5]) await expect(run(org.reportA1, 'API-381', body({ level }))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(run(org.reportA1, 'API-381', body({ answers: { ...answers, grow: 'y'.repeat(2000) } }))).resolves.toMatchObject({ version: 1 });
    // an older tab's level is accepted and ignored
    const old = await run<PilotSelfFeedbackWritten>(org.reportA1, 'API-381', body({ level: 3 }));
    expect((await env.DB.prepare('SELECT self_level FROM pilot_self_feedback WHERE id = ?1').bind(old.id).first<{ self_level: number | null }>())?.self_level).toBeNull();
    await env.DB.prepare('DELETE FROM pilot_self_feedback WHERE id = ?1').bind(old.id).run(); // so the later counts stay as they were
  });
});

describe('replying', () => {
  let id: string;
  beforeAll(async () => {
    id = (await mine(org.reportA1)).items.find((i) => i.state === 'submitted' && i.requestedBy !== null)!.id;
  });

  it('lets the direct manager reply, and edit the reply', async () => {
    const first = await reply(org.managerA, id, 'Thank you. Let us pick the alert ownership up on Monday.');
    expect(first.id).toBe(id);
    expect((await mine(org.reportA1)).items.find((i) => i.id === id)?.reply).toMatchObject({ comment: 'Thank you. Let us pick the alert ownership up on Monday.', by: { displayName: 'Manager A' } });
    const edited = await reply(org.managerA, id, 'Thank you. Alert ownership is yours from Monday.');
    expect(edited.version).toBe(first.version + 1);
    expect((await about(org.managerA, org.reportA1)).items.find((i) => i.id === id)?.reply?.comment).toBe('Thank you. Alert ownership is yours from Monday.');
  });

  it('refuses the chain and admins (they may see, not reply), and strangers (NOT_FOUND)', async () => {
    await expect(reply(org.head, id, 'Well done')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(reply(org.admin, id, 'Well done')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(reply(org.reportA1, id, 'Well done')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(reply(org.managerB, id, 'Well done')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(reply(outsider, id, 'Well done')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('wants a comment of 1 to 2000 characters', async () => {
    await expect(reply(org.managerA, id, '   ')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(reply(org.managerA, id, 'z'.repeat(2001))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('refuses a reply to an open request, and a cancelled one is not there', async () => {
    const open = await ask(org.managerA, org.reportA2);
    await expect(reply(org.managerA, open.id, 'Early')).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await withdraw(org.managerA, open.id);
    await expect(reply(org.managerA, open.id, 'Late')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('who reads what', () => {
  it('shows a person’s self feedback to them, their manager chain and admins, with what each may do', async () => {
    const asManager = await about(org.managerA, org.reportA1);
    expect(asManager).toMatchObject({ person: { id: org.reportA1.id, displayName: 'Report A1' }, canAsk: true, canReply: true });
    expect(asManager.items).toHaveLength(3); // the two above and the one the validation test made
    expect(await about(org.head, org.reportA1)).toMatchObject({ canAsk: false, canReply: false });
    expect((await about(org.head, org.reportA1)).items).toHaveLength(3);
    expect(await about(org.admin, org.reportA1)).toMatchObject({ canAsk: false, canReply: false });
    expect(await about(org.reportA1, org.reportA1)).toMatchObject({ canAsk: false, canReply: false });
  });

  it('answers NOT_FOUND to peers, other managers, strangers and an unknown person alike', async () => {
    for (const who of [org.reportA2, org.managerB, org.reportB1, outsider]) await expect(about(who, org.reportA1)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(org.admin, 'API-382', { params: { personId: '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f' } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('shows an open request to the manager, who may not ask again while it is open', async () => {
    const made = await ask(org.managerB, org.reportB1, 'Quarter end');
    const view = await about(org.managerB, org.reportB1);
    expect(view.open).toMatchObject({ id: made.id, requestNote: 'Quarter end' });
    expect(view).toMatchObject({ canAsk: false, canReply: true });
    expect((await about(org.head, org.reportB1)).open?.id).toBe(made.id);
    await withdraw(org.managerB, made.id);
    expect((await about(org.managerB, org.reportB1)).canAsk).toBe(true);
  });
});

describe('what is stored', () => {
  it('seals every text under the v1 prefix, never as written, and leaves a version and an audit event', async () => {
    const all = await rows<Record<string, string | null>>(`SELECT request_note_ct, answers_ct, reply_ct FROM pilot_self_feedback`);
    const texts = all.flatMap((r) => [r.request_note_ct, r.answers_ct, r.reply_ct]).filter((v): v is string => v !== null);
    expect(texts.length).toBeGreaterThan(4);
    for (const t of texts) {
      expect(t.startsWith('v1.')).toBe(true);
      for (const plain of ['Shipped the retry service', 'Alert ownership', 'Quarter end', 'Before our next one to one', 'alert ownership']) expect(t).not.toContain(plain);
    }
    const events = await rows<{ action: string; details: string | null }>(`SELECT action, details_json AS details FROM audit_event WHERE action = 'pilot.self_feedback.write'`);
    expect(events.length).toBeGreaterThan(8);
    for (const e of events) for (const plain of ['Shipped', 'ownership', 'Quarter end']) expect(e.details ?? '').not.toContain(plain);
  });

  it('binds a sealed text to its row: copied to another row it does not open', async () => {
    const [a, b] = await rows<{ id: string; answers_ct: string }>(`SELECT id, answers_ct FROM pilot_self_feedback WHERE state = 'submitted' LIMIT 2`);
    await rows(`UPDATE pilot_self_feedback SET answers_ct = ?2, version = version + 1 WHERE id = ?1`, b!.id, a!.answers_ct);
    const owner = await rows<{ person_id: string }>(`SELECT person_id FROM pilot_self_feedback WHERE id = ?1`, b!.id);
    const who = [org.reportA1, org.reportA2].find((p) => p.id === owner[0]!.person_id)!;
    await expect(mine(who)).rejects.toBeDefined();
    await rows(`UPDATE pilot_self_feedback SET answers_ct = ?2, version = version + 1 WHERE id = ?1`, b!.id, b!.answers_ct);
  });
});
