// The people admin's writes keep their promises when things go wrong: adding a person is ONE batch (the person, their
// invitation, their change-log line and every audit event commit together or not at all, and nothing is sent for an add
// that did not happen), and a write that matches nothing leaves no history. Every person is synthetic.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsPeopleAdded, WsPeopleWritten } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg, type TestPerson, withRivalBeforeWrite } from '../core/testkit.ts';
import { peopleEndpointsWith } from './endpoints.ts';
import type { MailMessage, MailSender } from './mail.ts';

let org: TestOrg;
const mail = { sent: [] as MailMessage[], accept: true, throws: false };
const sender: MailSender = {
  async send(message) {
    if (mail.throws) throw new Error('smtp down');
    mail.sent.push(message);
    return mail.accept;
  },
};
const withMail = peopleEndpointsWith({ mailer: () => sender });
const bare = peopleEndpointsWith({ mailer: () => null });

beforeAll(async () => {
  org = await createTestOrg();
  // a later statement of the add that fails: the invitation row of an address that starts "fail."
  await env.DB.exec(
    `CREATE TRIGGER test_invitation_fails BEFORE INSERT ON ws_invitation WHEN NEW.email LIKE 'fail.%' BEGIN SELECT RAISE(ABORT, 'test: invitation refused'); END`,
  );
});

const run = async <T>(table: ReturnType<typeof peopleEndpointsWith>, id: string, input: { params?: Record<string, string>; body?: unknown }): Promise<T> =>
  call<T>(table, id, await org.ctx(org.admin), input);
const add = (table: ReturnType<typeof peopleEndpointsWith>, label: string, extra: Record<string, unknown> = {}) =>
  run<WsPeopleAdded>(table, 'API-305', { body: { workEmail: `${label}@synthetic.example`, displayName: label, ...extra } });
const count = async (sql: string, ...binds: unknown[]): Promise<number> => (await rows(sql, ...binds)).length;

describe('adding a person', () => {
  it('is all or nothing: a failure in the later statements leaves no person, no line, no event, and sends no message', async () => {
    mail.sent.length = 0;
    const before = { events: await count(`SELECT event_id FROM audit_event`), lines: await count(`SELECT id FROM ws_activity`), people: await count(`SELECT id FROM person`) };
    await expect(add(withMail, 'fail.newcomer', { isAdmin: true })).rejects.toMatchObject({ code: 'INTERNAL' });
    expect(await count(`SELECT id FROM person WHERE work_email = 'fail.newcomer@synthetic.example'`)).toBe(0);
    expect(await count(`SELECT event_id FROM audit_event`)).toBe(before.events);
    expect(await count(`SELECT id FROM ws_activity`)).toBe(before.lines);
    expect(await count(`SELECT id FROM person`)).toBe(before.people);
    expect(await count(`SELECT id FROM ws_invitation WHERE email LIKE 'fail.%'`)).toBe(0);
    expect(mail.sent).toEqual([]);
    // and the address is free again
    await expect(add(bare, 'newcomer.after')).resolves.toMatchObject({ invitation: { sendState: 'not_configured' } });
  });

  it('commits the person, the line, the invitation and every event together, then records the message that went out', async () => {
    mail.sent.length = 0;
    mail.accept = true;
    const made = await add(withMail, 'newcomer.sent', { isAdmin: true });
    expect(made.invitation).toMatchObject({ sendState: 'sent' });
    expect(made.invitation.lastSentAt).not.toBeNull();
    expect(mail.sent).toHaveLength(1);
    const events = (await rows<{ action: string; resource_ids_json: string }>(`SELECT action, resource_ids_json FROM audit_event`)).filter((e) => e.resource_ids_json.includes(made.personId) || e.action === 'team.joiner');
    expect(events.filter((e) => e.resource_ids_json.includes(made.personId)).map((e) => e.action).sort()).toEqual(['people.add', 'people.invite', 'people.role']);
    expect(await count(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = 'added'`, made.personId)).toBe(1);
    expect(await rows(`SELECT send_state FROM ws_invitation WHERE person_id = ?1`, made.personId)).toEqual([{ send_state: 'sent' }]);
  });

  it('keeps the person when the message fails or the sender throws, with the invitation saying it is not confirmed', async () => {
    mail.accept = false;
    expect((await add(withMail, 'newcomer.refused')).invitation).toMatchObject({ sendState: 'failed', lastSentAt: null });
    mail.accept = true;
    mail.throws = true;
    const made = await add(withMail, 'newcomer.throws');
    mail.throws = false;
    expect(made.invitation).toMatchObject({ sendState: 'failed', lastSentAt: null });
    expect(await count(`SELECT id FROM person WHERE id = ?1`, made.personId)).toBe(1);
    expect(await count(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = 'added'`, made.personId)).toBe(1);
  });

  it('sends nothing when the address is already in use', async () => {
    mail.sent.length = 0;
    await add(bare, 'newcomer.twice');
    await expect(add(withMail, 'newcomer.twice')).rejects.toMatchObject({ code: 'CONFLICT_DUPLICATE' });
    expect(mail.sent).toEqual([]);
  });
});

describe('a person deactivated or reactivated or an admin removed at the same moment as another request does the same', () => {
  const person = async (label: string, extra: Record<string, unknown> = {}): Promise<TestPerson> => {
    const made = await add(bare, label, extra);
    return { id: made.personId, ref: '', email: `${label}@synthetic.example` };
  };
  const events = async (id: string): Promise<string[]> =>
    (await rows<{ resource_ids_json: string; details_json: string }>(`SELECT resource_ids_json, details_json FROM audit_event WHERE action IN ('people.update', 'people.role')`))
      .filter((e) => e.resource_ids_json.includes(id))
      .map((e) => e.details_json);

  it('deactivates once: one line, one event', async () => {
    const who = await person('leaver.one');
    const ctx = withRivalBeforeWrite(await org.ctx(org.admin), () => run(bare, 'API-308', { params: { id: who.id } }));
    await expect(call<WsPeopleWritten>(bare, 'API-308', ctx, { params: { id: who.id } })).resolves.toMatchObject({ person: { id: who.id } });
    expect(await count(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = 'deactivated'`, who.id)).toBe(1);
    expect(await events(who.id)).toHaveLength(1);
  });

  it('reactivates once: one line, one event', async () => {
    const who = await person('leaver.two');
    await run(bare, 'API-308', { params: { id: who.id } });
    const ctx = withRivalBeforeWrite(await org.ctx(org.admin), () => run(bare, 'API-309', { params: { id: who.id } }));
    await expect(call<WsPeopleWritten>(bare, 'API-309', ctx, { params: { id: who.id } })).resolves.toMatchObject({ person: { id: who.id } });
    expect(await count(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = 'reactivated'`, who.id)).toBe(1);
    expect(await events(who.id)).toHaveLength(2); // the deactivation and the one reactivation
  });

  it('removes the admin role once: the grant and one removal are the only events', async () => {
    const who = await person('admin.one', { isAdmin: true });
    const ctx = withRivalBeforeWrite(await org.ctx(org.admin), () => run(bare, 'API-307', { params: { id: who.id }, body: { admin: false } }));
    await expect(call<WsPeopleWritten>(bare, 'API-307', ctx, { params: { id: who.id }, body: { admin: false } })).resolves.toMatchObject({ person: { id: who.id } });
    expect(await events(who.id).then((e) => e.filter((d) => d.includes('"role"')))).toHaveLength(2);
  });
});
