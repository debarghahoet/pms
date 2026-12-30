// The people module on a database as production starts (migrations only), with the organisation the test kit makes the
// way production does: the bootstrap admin, then everyone else added by that admin through `provisionPerson`. Covers the
// main flow end to end (an admin adds a person by address, and that person can then sign in), the directory and its
// privacy, each write, and a stranger (Report B1, Manager B) refused every kind of private data. Every person is a role.
import { env } from 'cloudflare:test';
import { googleSignIn, newSessionId, sessionIdHash, UNKNOWN_IP_PREFIX, uaHash } from '@pms/access';
import { uuid } from '@pms/platform/ids';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsPeopleAdded, WsPeopleAdminDetail, WsPeopleLookedUp, WsPeopleTestEmail, WsPeopleDepartments, WsPeopleDirectory, WsPeoplePerson, WsPeopleRoster, WsPeopleWritten } from '@pms/contracts/api';
import { managerChain, managerOf, type WsContext, allReports } from '../core/index.ts';
import { addPerson, call, createTestOrg, ctxFor, NOW, rows, type TestOrg, TODAY } from '../core/testkit.ts';
import { INVITATION_SUBJECT } from './invitation.ts';
import type { MailMessage, MailSender } from './mail.ts';
import { peopleEndpointsWith } from './endpoints.ts';

let org: TestOrg;

/** The mail sender the tests bring: it records what it was asked to send, and can be told to fail. */
const mail = { sent: [] as MailMessage[], accept: true };
const fakeSender: MailSender = {
  async send(message) {
    mail.sent.push(message);
    return mail.accept;
  },
};
/** The table with a sender configured; `bare` is the same table with none, as production has before the bindings are set. */
const withMail = peopleEndpointsWith({ mailer: () => fakeSender });
const bare = peopleEndpointsWith({ mailer: () => null });

beforeAll(async () => {
  org = await createTestOrg();
});

const as = (who: Parameters<TestOrg['ctx']>[0], environment?: Record<string, unknown>) => org.ctx(who, environment === undefined ? {} : { env: environment });

/** Adds a person as the admin, with a fixed domain-valid address. */
async function add(label: string, extra: Record<string, unknown> = {}, table = bare): Promise<WsPeopleAdded & { email: string }> {
  const email = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@synthetic.example`;
  const made = await call<WsPeopleAdded>(table, 'API-305', await as(org.admin), { body: { workEmail: email, displayName: label, ...extra } });
  return { ...made, email };
}

const roster = async (query: Record<string, string> = {}) => call<WsPeopleRoster>(bare, 'API-302', await as(org.admin), { query });
const adminOf = async (id: string) => (await call<WsPeopleAdminDetail>(bare, 'API-304', await as(org.admin), { params: { id } })).person;

/** The Google sign-in of the access module, with claims for `email`, on a fresh session. */
const subjects = new Map<string, string>();
async function signIn(email: string, name: string | null = null): Promise<{ ok: boolean; outcome?: string; sessionHash: string }> {
  const sub = subjects.get(email) ?? uuid(); // one Google account per address, as sign-in binds it
  subjects.set(email, sub);
  const sessionHash = await sessionIdHash(newSessionId(), 'test-pepper-for-the-people-module-tests');
  const result = await googleSignIn(
    env.DB,
    { sub, email, emailVerified: true, hd: 'synthetic.example', nonce: null, iat: 0, authTime: null, amr: null, name },
    { sessionIdHash: sessionHash, now: NOW, origin: { requestId: uuid(), ipPrefix: UNKNOWN_IP_PREFIX, uaHash: await uaHash('test') } },
    new Budget(REQUEST_LIMITS),
    ['synthetic.example'],
  );
  return result.ok ? { ok: true, sessionHash } : { ok: false, outcome: result.outcome, sessionHash };
}

describe('the main flow, on a migrations-only database', () => {
  it('lets the bootstrap admin add a person by address, who can then sign in', async () => {
    // Before: no such person can sign in.
    expect(await signIn('tech.engineer.c1@synthetic.example')).toMatchObject({ ok: false, outcome: 'no_access' });

    const made = await call<WsPeopleAdded>(bare, 'API-305', await as(org.admin), {
      body: { workEmail: ' Tech.Engineer.C1@Synthetic.Example ', displayName: 'Tech Engineer C1', designation: 'Engineer', departmentId: org.departments.a, managerId: org.managerA.id },
    });
    expect(made.invitation).toMatchObject({ sendState: 'not_configured', lastSentAt: null });

    // Added, with everything sign-in and the org helpers read.
    const added = await adminOf(made.personId);
    expect(added).toMatchObject({
      workEmail: 'tech.engineer.c1@synthetic.example',
      displayName: 'Tech Engineer C1',
      designation: 'Engineer',
      department: { id: org.departments.a, name: 'Department A' },
      manager: { id: org.managerA.id, displayName: 'Manager A' },
      employmentType: 'employee',
      joinedOn: TODAY,
      state: 'invited',
      isAdmin: false,
    });
    expect(await managerOf(await ctxFor(org.admin), made.personId)).toBe(org.managerA.id);
    expect((await rows('SELECT 1 FROM person_ref WHERE person_id = ?1', made.personId)).length).toBe(1);
    expect((await rows('SELECT 1 FROM employment_period WHERE person_id = ?1 AND exited_on IS NULL', made.personId)).length).toBe(1);

    // They sign in with their work account, and are then Active.
    expect(await signIn('tech.engineer.c1@synthetic.example', 'Tech Engineer C1')).toMatchObject({ ok: true });
    expect((await adminOf(made.personId)).state).toBe('active');
    expect((await rows<{ accepted_at: string | null }>('SELECT accepted_at FROM ws_invitation WHERE person_id = ?1', made.personId))[0]?.accepted_at).not.toBeNull();

    // And they are in the directory for everyone, with a manager and no address.
    const directory = await call<WsPeopleDirectory>(bare, 'API-300', await as(org.reportB1), { query: { q: 'Tech Engineer C' } });
    expect(directory.items.map((p) => p.displayName)).toEqual(['Tech Engineer C1']);
    expect(directory.items[0]?.manager).toEqual({ id: org.managerA.id, displayName: 'Manager A' });
  });

  it('writes the audit events and the change log, without values', async () => {
    const made = await add('Product Member A');
    const events = await rows<{ action: string; details: string | null }>(
      `SELECT action, details_json AS details FROM audit_event WHERE subject_person_ref = (SELECT ref FROM person_ref WHERE person_id = ?1) ORDER BY seq`,
      made.personId,
    );
    expect(events.map((e) => e.action)).toEqual(expect.arrayContaining(['team.joiner', 'people.add', 'people.invite']));
    for (const e of events) expect(e.details ?? '').not.toContain('synthetic.example');
    expect((await rows('SELECT summary FROM ws_activity WHERE entity_kind = ?1 AND entity_id = ?2', 'person', made.personId)).length).toBe(1);
  });

  it('refuses an address that is taken, malformed or in a domain that cannot sign in, naming the reason', async () => {
    await add('Product Member B');
    const admin = await as(org.admin);
    const refused = (email: string, extra: Record<string, unknown> = {}) =>
      call(bare, 'API-305', admin, { body: { workEmail: email, displayName: 'Someone', ...extra } });
    await expect(refused('PRODUCT.MEMBER.B@synthetic.example')).rejects.toMatchObject({ code: 'CONFLICT_DUPLICATE', details: { refusal: 'email_in_use', fields: ['workEmail'] } });
    await expect(refused('not-an-address')).rejects.toMatchObject({ code: 'VALIDATION_FAILED', details: { refusal: 'email_invalid' } });
    await expect(refused('someone.else@synthetic.example', { departmentId: uuid() })).rejects.toMatchObject({ details: { refusal: 'department_not_found' } });
    await expect(refused('someone.else@synthetic.example', { managerId: uuid() })).rejects.toMatchObject({ details: { refusal: 'manager_not_found' } });
    expect((await rows('SELECT 1 FROM person WHERE work_email = ?1', 'someone.else@synthetic.example')).length).toBe(0);
  });

  it('takes its domains from ALLOWED_HD in production, where synthetic.example is not one', async () => {
    const body = { workEmail: 'tech.engineer.d1@synthetic.example', displayName: 'Tech Engineer D1' };
    const production = { ENVIRONMENT: 'production', ALLOWED_HD: '<set by deploy-prod from ALLOWED_HD>' };
    await expect(call(bare, 'API-305', await as(org.admin, production), { body })).rejects.toMatchObject({ details: { refusal: 'email_domain_not_allowed' } });
    // another company's domain only: the synthetic address is refused, as any address outside the list is
    const other = { ENVIRONMENT: 'production', ALLOWED_HD: 'work.synthetic.example' };
    await expect(call(bare, 'API-305', await as(org.admin, other), { body })).rejects.toMatchObject({ details: { refusal: 'email_domain_not_allowed' } });
    const allowed = { ENVIRONMENT: 'production', ALLOWED_HD: 'work.synthetic.example, synthetic.example' };
    await expect(call(bare, 'API-305', await as(org.admin, allowed), { body })).resolves.toMatchObject({ invitation: { sendState: 'not_configured' } });
  });
});

describe('the test email', () => {
  const adminEmail = async (): Promise<string> => String((await rows<{ work_email: string }>('SELECT work_email FROM person WHERE id = ?1', org.admin.id))[0]?.work_email);
  const failing = (step: string, code: number | null): MailSender => ({
    send: async () => false,
    deliver: async () => ({ ok: false, step, code }),
  });

  it('sends the invitation to the admin\'s own address, and says it was sent', async () => {
    mail.sent.length = 0;
    mail.accept = true;
    const result = await call<WsPeopleTestEmail>(withMail, 'API-313', await as(org.admin));
    expect(result).toEqual({ result: 'sent', step: null, code: null });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.to).toBe(await adminEmail());
    expect(mail.sent[0]?.html).toContain('Accept invitation');
    expect(mail.sent[0]?.text).toContain('HR Admin A invited you to join.');
  });

  it('says the mail settings are missing when there is no sender', async () => {
    expect(await call<WsPeopleTestEmail>(bare, 'API-313', await as(org.admin))).toEqual({ result: 'not_configured', step: null, code: null });
  });

  it('gives the server\'s reply code and the step when the send fails, and just a failure when there is none', async () => {
    const refused = peopleEndpointsWith({ mailer: () => failing('auth', 535) });
    expect(await call<WsPeopleTestEmail>(refused, 'API-313', await as(org.admin))).toEqual({ result: 'failed', step: 'auth', code: 535 });
    const silent = peopleEndpointsWith({ mailer: () => failing('hello', null) });
    expect(await call<WsPeopleTestEmail>(silent, 'API-313', await as(org.admin))).toEqual({ result: 'failed', step: 'hello', code: null });
    mail.accept = false; // a sender that can only say yes or no
    expect(await call<WsPeopleTestEmail>(withMail, 'API-313', await as(org.admin))).toEqual({ result: 'failed', step: 'send', code: null });
    mail.accept = true;
  });

  it('is for an admin only', async () => {
    mail.sent.length = 0;
    await expect(call(withMail, 'API-313', await as(org.reportB1))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(call(withMail, 'API-313', await as(org.managerA))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mail.sent).toHaveLength(0);
  });
});

describe('looking up the managers a file names', () => {
  it('says which addresses belong to people who can be a manager: any case, not people who have left, not strangers', async () => {
    const here = await add('Lookup Manager A');
    const left = await add('Lookup Manager B');
    await call(bare, 'API-308', await as(org.admin), { params: { id: left.personId } });
    const asked = [here.email.toUpperCase(), left.email, 'nobody.at.all@synthetic.example', here.email];
    const result = await call<WsPeopleLookedUp>(bare, 'API-314', await as(org.admin), { body: { emails: asked } });
    expect(result).toEqual({ found: [here.email] });
  });

  it('is for an admin only, and takes a file\'s worth at most', async () => {
    await expect(call(bare, 'API-314', await as(org.managerA), { body: { emails: ['a@synthetic.example'] } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const many = Array.from({ length: 500 }, (_, i) => `lookup.person.${i}@synthetic.example`);
    expect((await call<WsPeopleLookedUp>(bare, 'API-314', await as(org.admin), { body: { emails: many } })).found).toEqual([]);
    await expect(call(bare, 'API-314', await as(org.admin), { body: { emails: [...many, 'one.more@synthetic.example'] } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('invitations', () => {
  it('sends the invitation, naming who invited and nothing else about the person, when a sender is configured, and marks a failure without failing the add', async () => {
    mail.sent.length = 0;
    mail.accept = true;
    const sent = await add('Sales Member A', {}, withMail);
    expect(sent.invitation).toMatchObject({ sendState: 'sent', lastSentAt: NOW });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: sent.email, subject: INVITATION_SUBJECT, date: NOW });
    expect(mail.sent[0]?.text).toBe(
      [
        "You're invited to the performance workspace",
        'HR Admin A invited you to join. Set your goals and see how they are going.',
        'Accept invitation: https://app.synthetic.example/sign-in?return=%2Fhome',
        'Sign in with your work Google account.',
        "You're getting this email because HR Admin A added you to the performance workspace. You don't need to reply.",
      ].join('\n\n'),
    );
    expect(mail.sent[0]?.html).toContain('href="https://app.synthetic.example/sign-in?return=%2Fhome"');
    for (const part of [mail.sent[0]?.text, mail.sent[0]?.html]) expect(part).not.toContain('Sales Member A');

    mail.accept = false;
    const failed = await add('Sales Member B', {}, withMail);
    expect(failed.invitation).toMatchObject({ sendState: 'failed', lastSentAt: null });
    expect((await adminOf(failed.personId)).state).toBe('invited'); // the person exists

    // Resend: tries again, keeps the first invited time, and a success is recorded.
    mail.accept = true;
    const again = await call<{ invitation: WsPeopleAdded['invitation'] }>(withMail, 'API-310', await as(org.admin), { params: { id: failed.personId } });
    expect(again.invitation).toMatchObject({ sendState: 'sent', lastSentAt: NOW, invitedAt: failed.invitation.invitedAt });
    expect(mail.sent).toHaveLength(3);
  });

  it('names the organisation in the subject and the headline when ORG_NAME is set', async () => {
    mail.sent.length = 0;
    mail.accept = true;
    await add('Sales Member A2', {}, withMail); // the default wording first
    expect(mail.sent[0]?.subject).toBe("You're invited to the performance workspace");
    const email = 'sales.member.a3@synthetic.example';
    await call<WsPeopleAdded>(withMail, 'API-305', await as(org.admin, { ORG_NAME: 'Synthetic Works' }), { body: { workEmail: email, displayName: 'Sales Member A3' } });
    expect(mail.sent[1]?.subject).toBe("You're invited to the Synthetic Works performance workspace");
    expect(mail.sent[1]?.html).toContain("You&#39;re invited to the Synthetic Works performance workspace");
  });

  it('marks "not configured" without a sender, and a person who signed in needs no invitation', async () => {
    const made = await add('Sales Member C');
    expect((await adminOf(made.personId)).invitation).toMatchObject({ sendState: 'not_configured' });
    const resent = await call<{ invitation: WsPeopleAdded['invitation'] }>(bare, 'API-310', await as(org.admin), { params: { id: made.personId } });
    expect(resent.invitation.sendState).toBe('not_configured');

    await signIn(made.email);
    await expect(call(bare, 'API-310', await as(org.admin), { params: { id: made.personId } })).rejects.toMatchObject({ details: { refusal: 'not_invited' } });
  });

  it('makes the invitation of a person who has none (added another way) when it is sent', async () => {
    const stray = await addPerson('Sales Member D'); // a row with no ws_invitation
    expect((await adminOf(stray.id)).invitation).toBeNull();
    const sent = await call<{ invitation: WsPeopleAdded['invitation'] }>(withMail, 'API-310', await as(org.admin), { params: { id: stray.id } });
    expect(sent.invitation.sendState).toBe('sent');
    expect((await adminOf(stray.id)).invitation).toMatchObject({ sendState: 'sent' });
  });
});

describe('the directory', () => {
  it('lists people who have not left, searched by name, filtered by department, with a total', async () => {
    const ctx = await as(org.reportB1);
    const all = await call<WsPeopleDirectory>(bare, 'API-300', ctx);
    expect(all.total).toBeGreaterThanOrEqual(7);
    expect(all.items.map((p) => p.displayName)).toEqual([...all.items.map((p) => p.displayName)].sort((a, b) => a.localeCompare(b)));

    const byName = await call<WsPeopleDirectory>(bare, 'API-300', ctx, { query: { q: 'a1' } });
    expect(byName.items.map((p) => p.displayName)).toEqual(['Report A1']);
    const inB = await call<WsPeopleDirectory>(bare, 'API-300', ctx, { query: { departmentId: org.departments.b } });
    expect(inB.items.map((p) => p.displayName).sort()).toEqual(['Manager B', 'Report B1']);
    expect(inB.total).toBe(2);
    const paged = await call<WsPeopleDirectory>(bare, 'API-300', ctx, { query: { limit: '2', offset: '1' } });
    expect(paged.items).toHaveLength(2);
    expect(paged.total).toBe(all.total);
    // a wildcard typed in the search is text, not a pattern
    expect((await call<WsPeopleDirectory>(bare, 'API-300', ctx, { query: { q: '%' } })).items).toEqual([]);
  });

  it('leaves out people who have left and suspended people, and carries no private field', async () => {
    const gone = await addPerson('Tech Engineer X', { status: 'exited', departmentId: org.departments.a });
    const held = await addPerson('Tech Engineer Y', { suspended: true, departmentId: org.departments.a });
    const answer = await call<WsPeopleDirectory>(bare, 'API-300', await as(org.reportB1), { query: { departmentId: org.departments.a } });
    const names = answer.items.map((p) => p.displayName);
    expect(names).not.toContain('Tech Engineer X');
    expect(names).not.toContain('Tech Engineer Y');
    const text = JSON.stringify(answer);
    expect(text).not.toContain('@synthetic.example');
    expect(text).not.toContain('workEmail');
    expect(text).not.toContain(gone.id);
    expect(text).not.toContain(held.id);
  });

  it("shows a person's page to everyone: who they are, who they report to, who reports to them", async () => {
    const page = await call<WsPeoplePerson>(bare, 'API-303', await as(org.reportB1), { params: { id: org.managerA.id } });
    expect(page.person).toMatchObject({ displayName: 'Manager A', designation: 'Manager', department: { name: 'Department A' } });
    expect(page.manager?.displayName).toBe('Department Head A');
    expect(page.directReports.map((p) => p.displayName)).toEqual(expect.arrayContaining(['Report A1', 'Report A2']));
    expect(page.reportCount).toBe(page.directReports.length);
    expect(page.state).toBe('active');
    expect(JSON.stringify(page)).not.toContain('@synthetic.example');
  });

  it('answers NOT_FOUND for a person who has left to everyone but an admin', async () => {
    const left = await addPerson('Tech Engineer Z', { status: 'exited' });
    await expect(call(bare, 'API-303', await as(org.reportB1), { params: { id: left.id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(bare, 'API-303', await as(org.reportB1), { params: { id: uuid() } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await call<WsPeoplePerson>(bare, 'API-303', await as(org.admin), { params: { id: left.id } })).toMatchObject({ state: 'deactivated' });
  });

  it("gives everyone the departments' names and counts, and only the admin how they are arranged", async () => {
    const mine = await call<WsPeopleDepartments>(bare, 'API-301', await as(org.reportB1));
    expect(mine.items.map((d) => d.name)).toEqual(expect.arrayContaining(['Department A', 'Department B']));
    for (const d of mine.items) {
      expect(d.parent).toBeNull();
      expect(d.head).toBeNull();
    }
    const departmentA = mine.items.find((d) => d.name === 'Department A');
    expect(departmentA?.peopleCount).toBeGreaterThanOrEqual(4);
  });
});

describe('a stranger is refused each kind of private data', () => {
  const body = (extra: object = {}) => ({ workEmail: 'stranger.try@synthetic.example', displayName: 'Stranger Try', ...extra });
  const callers = () => [org.reportB1, org.managerB];

  it('refuses the admin table, the admin details and every write with FORBIDDEN, and changes nothing', async () => {
    const target = org.reportA1.id;
    const before = await rows('SELECT work_email, display_name, status, designation, department_id, version FROM person ORDER BY id');
    const roles = await rows('SELECT person_id, state FROM role_grant ORDER BY id');
    for (const who of callers()) {
      const ctx = await as(who);
      const refused = async (id: string, input: Parameters<typeof call>[3] = {}) =>
        expect(call(bare, id, ctx, input)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await refused('API-302');
      await refused('API-304', { params: { id: target } });
      await refused('API-305', { body: body() });
      await refused('API-306', { params: { id: target }, body: { designation: 'Chief' } });
      await refused('API-307', { params: { id: target }, body: { admin: true } });
      await refused('API-308', { params: { id: target } });
      await refused('API-309', { params: { id: target } });
      await refused('API-310', { params: { id: target } });
      await refused('API-311', { body: { name: 'Stranger Unit' } });
      await refused('API-312', { params: { id: org.departments.a }, body: { name: 'Stranger Unit' } });
    }
    expect(await rows('SELECT work_email, display_name, status, designation, department_id, version FROM person ORDER BY id')).toEqual(before);
    expect(await rows('SELECT person_id, state FROM role_grant ORDER BY id')).toEqual(roles);
    expect((await rows(`SELECT 1 FROM person WHERE work_email = 'stranger.try@synthetic.example'`)).length).toBe(0);
    expect((await rows(`SELECT 1 FROM org_unit WHERE name = 'Stranger Unit'`)).length).toBe(0);
  });

  it('tells a stranger nothing about a person who has left, or who does not exist, through the admin details', async () => {
    const left = await addPerson('Tech Engineer W', { status: 'exited' });
    for (const who of callers()) {
      const ctx = await as(who);
      await expect(call(bare, 'API-304', ctx, { params: { id: left.id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(call(bare, 'API-304', ctx, { params: { id: uuid() } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
  });

  it("never lets a viewed person's own rights grow: an admin viewing as a stranger gets the stranger's answers", async () => {
    const viewing = { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: NOW, expiresAt: NOW };
    const ctx = { ...(await as(org.reportB1)), viewAs: viewing } as WsContext;
    await expect(call(bare, 'API-302', ctx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const page = await call<WsPeoplePerson>(bare, 'API-303', ctx, { params: { id: org.managerA.id } });
    expect(JSON.stringify(page)).not.toContain('@synthetic.example');
  });
});

describe('the admin table', () => {
  it('lists everyone with their state and counts per state, filtered and paged', async () => {
    expect(await signIn(org.admin.email)).toMatchObject({ ok: true }); // the bootstrap admin's first sign-in, which the test kit does not make
    const all = await roster();
    expect(all.counts.all).toBe(all.counts.invited + all.counts.active + all.counts.deactivated);
    expect(all.counts.deactivated).toBeGreaterThanOrEqual(3);
    expect(all.counts.invited).toBeGreaterThanOrEqual(1);
    expect(all.items.find((p) => p.displayName === 'HR Admin A')).toMatchObject({ state: 'active', isAdmin: true, invitation: null });

    const invited = await roster({ state: 'invited' });
    expect(invited.total).toBe(all.counts.invited);
    expect(invited.items.every((p) => p.state === 'invited')).toBe(true);
    expect(invited.counts).toEqual(all.counts); // counts ignore the state filter, so the tabs keep their numbers

    const searched = await roster({ q: 'tech engineer c1', departmentId: org.departments.a });
    expect(searched.items.map((p) => p.displayName)).toEqual(['Tech Engineer C1']);
    const page = await roster({ limit: '3', offset: '3' });
    expect(page.items).toHaveLength(3);
    expect(page.total).toBe(all.total);
  });

  it('answers a state for a deactivated or suspended person, and the details with their report count', async () => {
    const left = await addPerson('Tech Engineer V', { status: 'exited' });
    expect((await adminOf(left.id)).state).toBe('deactivated');
    const detail = await call<WsPeopleAdminDetail>(bare, 'API-304', await as(org.admin), { params: { id: org.managerA.id } });
    expect(detail.reportCount).toBeGreaterThanOrEqual(2);
    expect(detail.person.manager?.displayName).toBe('Department Head A');
    await expect(call(bare, 'API-304', await as(org.admin), { params: { id: uuid() } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('editing a person', () => {
  it('changes name, designation, department, employment type and joining date, and writes only the fields that differ', async () => {
    const made = await add('Tech Engineer E1', { departmentId: org.departments.a });
    const updated = await call<WsPeopleWritten>(bare, 'API-306', await as(org.admin), {
      params: { id: made.personId },
      body: { displayName: 'Tech Engineer E1 Renamed', designation: 'Senior Engineer', departmentId: org.departments.b, employmentType: 'contract', joinedOn: '2026-12-01' },
    });
    expect(updated.person).toMatchObject({
      displayName: 'Tech Engineer E1 Renamed',
      designation: 'Senior Engineer',
      department: { id: org.departments.b },
      employmentType: 'contract',
      joinedOn: '2026-12-01',
    });
    // one open department assignment, in the new department, though it was made and changed the same day
    expect(await rows('SELECT org_unit_id FROM person_org_unit WHERE person_id = ?1 AND valid_to IS NULL', made.personId)).toEqual([{ org_unit_id: org.departments.b }]);
    expect(await rows('SELECT joined_on FROM employment_period WHERE person_id = ?1', made.personId)).toEqual([{ joined_on: '2026-12-01' }]);
    const events = await rows<{ action: string }>(`SELECT action FROM audit_event WHERE action = 'people.update' ORDER BY seq DESC LIMIT 1`);
    expect(events).toEqual([{ action: 'people.update' }]);

    const same = await call<WsPeopleWritten>(bare, 'API-306', await as(org.admin), { params: { id: made.personId }, body: { designation: 'Senior Engineer' } });
    expect(same.person.designation).toBe('Senior Engineer');
    const cleared = await call<WsPeopleWritten>(bare, 'API-306', await as(org.admin), { params: { id: made.personId }, body: { designation: null, departmentId: null } });
    expect(cleared.person).toMatchObject({ designation: null, department: null });
    expect(await rows('SELECT 1 FROM person_org_unit WHERE person_id = ?1 AND valid_to IS NULL', made.personId)).toEqual([]);
  });

  it('closes the old reporting line and opens a new one, on the day the first began and on a later day', async () => {
    // same day: the first line began today (the way production adds people), so it is voided, not ended
    const made = await add('Tech Engineer E2', { managerId: org.managerA.id });
    const moved = await call<WsPeopleWritten>(bare, 'API-306', await as(org.admin), { params: { id: made.personId }, body: { managerId: org.managerB.id } });
    expect(moved.person.manager).toEqual({ id: org.managerB.id, displayName: 'Manager B' });
    expect(await managerOf(await ctxFor(org.admin), made.personId)).toBe(org.managerB.id);
    const lines = await rows<{ manager_person_id: string; valid_from: string; valid_to: string | null; voided_at: string | null; source: string }>(
      'SELECT manager_person_id, valid_from, valid_to, voided_at, source FROM reporting_line WHERE person_id = ?1 ORDER BY created_at, valid_from',
      made.personId,
    );
    expect(lines.filter((l) => l.voided_at === null)).toHaveLength(1);
    expect(lines.find((l) => l.voided_at !== null)).toMatchObject({ manager_person_id: org.managerA.id });
    expect(lines.find((l) => l.voided_at === null)).toMatchObject({ manager_person_id: org.managerB.id, valid_from: TODAY, valid_to: null, source: 'succession' });

    // an older line (since last year) ends today and keeps its history
    const old = await addPerson('Tech Engineer E3', { managerId: org.managerA.id, departmentId: org.departments.a });
    await call(bare, 'API-306', await as(org.admin), { params: { id: old.id }, body: { managerId: org.managerB.id } });
    expect(
      await rows('SELECT manager_person_id, valid_from, valid_to, voided_at FROM reporting_line WHERE person_id = ?1 ORDER BY valid_from', old.id),
    ).toEqual([
      { manager_person_id: org.managerA.id, valid_from: '2025-01-01', valid_to: TODAY, voided_at: null },
      { manager_person_id: org.managerB.id, valid_from: TODAY, valid_to: null, voided_at: null },
    ]);
    expect(await managerChain(await ctxFor(org.admin), old.id)).toEqual([org.managerB.id, org.head.id]);

    // and again the same day: the line that began today goes, the history stays
    await call(bare, 'API-306', await as(org.admin), { params: { id: old.id }, body: { managerId: org.managerA.id } });
    expect(await managerOf(await ctxFor(org.admin), old.id)).toBe(org.managerA.id);
    const removed = await call<WsPeopleWritten>(bare, 'API-306', await as(org.admin), { params: { id: old.id }, body: { managerId: null } });
    expect(removed.person.manager).toBeNull();
    expect(await managerOf(await ctxFor(org.admin), old.id)).toBeNull();
  });

  it('keeps the manager chain table true when a manager with a team moves', async () => {
    const lead = await add('Tech Lead K', { managerId: org.managerA.id });
    const member = await add('Tech Engineer K', { managerId: lead.personId });
    const ancestors = async (id: string) =>
      (await rows<{ ancestor_id: string; depth: number }>('SELECT ancestor_id, depth FROM org_ancestor WHERE descendant_id = ?1 ORDER BY depth', id)).map((r) => `${r.ancestor_id}:${r.depth}`);
    expect(await ancestors(member.personId)).toEqual([`${member.personId}:0`, `${lead.personId}:1`, `${org.managerA.id}:2`, `${org.head.id}:3`]);

    await call(bare, 'API-306', await as(org.admin), { params: { id: lead.personId }, body: { managerId: org.managerB.id } });
    expect(await ancestors(lead.personId)).toEqual([`${lead.personId}:0`, `${org.managerB.id}:1`, `${org.head.id}:2`]);
    expect(await ancestors(member.personId)).toEqual([`${member.personId}:0`, `${lead.personId}:1`, `${org.managerB.id}:2`, `${org.head.id}:3`]);
    // the table agrees with the reporting lines the org helpers walk
    expect(await managerChain(await ctxFor(org.admin), member.personId)).toEqual([lead.personId, org.managerB.id, org.head.id]);
    expect(await allReports(await ctxFor(org.admin), org.managerB.id)).toEqual(expect.arrayContaining([lead.personId, member.personId]));
    expect(await allReports(await ctxFor(org.admin), org.managerA.id)).not.toContain(member.personId);
  });

  it('refuses a manager who is the person, who reports to them, or who has left, and an unknown manager address', async () => {
    const admin = await as(org.admin);
    const made = await add('Tech Engineer E4', { managerId: org.managerA.id });
    const under = await add('Tech Engineer E5', { managerId: made.personId });
    const edit = (id: string, input: object) => call(bare, 'API-306', admin, { params: { id }, body: input });
    await expect(edit(made.personId, { managerId: made.personId })).rejects.toMatchObject({ details: { refusal: 'manager_self' } });
    await expect(edit(made.personId, { managerId: under.personId })).rejects.toMatchObject({ details: { refusal: 'manager_below' } });
    const left = await addPerson('Tech Manager X', { status: 'exited' });
    await expect(edit(made.personId, { managerId: left.id })).rejects.toMatchObject({ details: { refusal: 'manager_not_found' } });
    await expect(edit(made.personId, { managerEmail: 'nobody@synthetic.example' })).rejects.toMatchObject({ details: { refusal: 'manager_not_found', fields: ['managerEmail'] } });
    await expect(edit(made.personId, { departmentId: uuid() })).rejects.toMatchObject({ details: { refusal: 'department_not_found' } });
    await expect(edit(uuid(), { designation: 'x' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // the contract itself: nothing to change, or two ways to name the manager
    await expect(edit(made.personId, {})).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(edit(made.personId, { managerId: org.managerA.id, managerEmail: org.managerA.email })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('names the manager by work address, in any case, which is how a file of people is set up', async () => {
    const made = await add('Tech Engineer E6');
    const set = await call<WsPeopleWritten>(bare, 'API-306', await as(org.admin), { params: { id: made.personId }, body: { managerEmail: org.managerB.email.toUpperCase() } });
    expect(set.person.manager?.id).toBe(org.managerB.id);
  });

  it('does not edit someone who has been deactivated', async () => {
    const left = await addPerson('Tech Engineer E7', { status: 'exited' });
    await expect(call(bare, 'API-306', await as(org.admin), { params: { id: left.id }, body: { designation: 'x' } })).rejects.toMatchObject({ details: { refusal: 'person_deactivated' } });
  });
});

describe('the admin role', () => {
  it('grants and removes it, so that the person can then use (or no longer use) the admin side', async () => {
    const made = await add('Tech Admin B');
    const second = await call<WsPeopleWritten>(bare, 'API-307', await as(org.admin), { params: { id: made.personId }, body: { admin: true } });
    expect(second.person.isAdmin).toBe(true);
    expect((await roster()).items.find((p) => p.id === made.personId)?.isAdmin).toBe(true);
    await expect(call(bare, 'API-302', await ctxFor(made.personId))).resolves.toBeDefined();
    // granting again changes nothing and audits nothing more
    const events = async () => (await rows(`SELECT 1 FROM audit_event WHERE action = 'people.role'`)).length;
    const before = await events();
    await call(bare, 'API-307', await as(org.admin), { params: { id: made.personId }, body: { admin: true } });
    expect(await events()).toBe(before);

    const removed = await call<WsPeopleWritten>(bare, 'API-307', await as(org.admin), { params: { id: made.personId }, body: { admin: false } });
    expect(removed.person.isAdmin).toBe(false);
    await expect(call(bare, 'API-302', await ctxFor(made.personId))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await rows(`SELECT state FROM role_grant WHERE person_id = ?1`, made.personId)).every((r) => r.state === 'revoked')).toBe(true);
  });

  it('never removes the last admin who can sign in', async () => {
    // HR Admin A is the only admin so far in this file apart from those the tests above made and unmade
    const second = await add('Tech Admin C', { isAdmin: true });
    expect((await adminOf(second.personId)).isAdmin).toBe(true);
    // the second removes the first: fine, and now the second is the last
    await call(bare, 'API-307', await ctxFor(second.personId), { params: { id: org.admin.id }, body: { admin: false } });
    await expect(call(bare, 'API-307', await ctxFor(second.personId), { params: { id: second.personId }, body: { admin: false } })).rejects.toMatchObject({
      code: 'CONFLICT_STATE',
      details: { refusal: 'last_admin' },
    });
    const stillAdmin = await call<WsPeopleAdminDetail>(bare, 'API-304', await ctxFor(second.personId), { params: { id: second.personId } });
    expect(stillAdmin.person.isAdmin).toBe(true);
    // restore the first for the rest of the file
    await call(bare, 'API-307', await ctxFor(second.personId), { params: { id: org.admin.id }, body: { admin: true } });
    await call(bare, 'API-307', await as(org.admin), { params: { id: second.personId }, body: { admin: false } });
  });

  it('keeps the guard when the other admin has left or cannot sign in', async () => {
    const made = await add('Tech Admin D', { isAdmin: true });
    await call(bare, 'API-308', await as(org.admin), { params: { id: made.personId } });
    // the deactivated admin does not count: the one remaining admin cannot be removed
    await expect(call(bare, 'API-307', await as(org.admin), { params: { id: org.admin.id }, body: { admin: false } })).rejects.toMatchObject({ details: { refusal: 'last_admin' } });
  });

  it('refuses to remove the role from a deploy\'s bootstrap address, which the next sign-in would grant again', async () => {
    const made = await add('Tech Admin E', { isAdmin: true });
    const ctx = await as(org.admin, { BOOTSTRAP_ADMIN_EMAIL: `${made.email.toUpperCase()}, other@synthetic.example` });
    await expect(call(bare, 'API-307', ctx, { params: { id: made.personId }, body: { admin: false } })).rejects.toMatchObject({ details: { refusal: 'bootstrap_admin' } });
  });

  it('does not grant the role to someone who has left', async () => {
    const left = await addPerson('Tech Engineer U', { status: 'exited' });
    await expect(call(bare, 'API-307', await as(org.admin), { params: { id: left.id }, body: { admin: true } })).rejects.toMatchObject({ details: { refusal: 'person_deactivated' } });
  });
});

describe('deactivating and reactivating', () => {
  it('ends access at once and restores it, on the day the person was added', async () => {
    const made = await add('Tech Engineer F1', { managerId: org.managerA.id });
    const first = await signIn(made.email);
    expect(first.ok).toBe(true);
    expect((await rows('SELECT 1 FROM session WHERE person_id = ?1', made.personId)).length).toBe(1);

    const gone = await call<WsPeopleWritten>(bare, 'API-308', await as(org.admin), { params: { id: made.personId } });
    expect(gone.person).toMatchObject({ state: 'deactivated', exitedOn: TODAY });
    expect((await rows('SELECT 1 FROM session WHERE person_id = ?1', made.personId)).length).toBe(0);
    expect(await signIn(made.email)).toMatchObject({ ok: false, outcome: 'no_access' });
    expect((await call<WsPeopleDirectory>(bare, 'API-300', await as(org.reportB1), { query: { q: 'Tech Engineer F1' } })).items).toEqual([]);
    expect(await allReports(await ctxFor(org.admin), org.managerA.id)).not.toContain(made.personId);
    await expect(call(bare, 'API-308', await as(org.admin), { params: { id: made.personId } })).rejects.toMatchObject({ details: { refusal: 'person_deactivated' } });

    const back = await call<WsPeopleWritten>(bare, 'API-309', await as(org.admin), { params: { id: made.personId } });
    expect(back.person).toMatchObject({ state: 'active', exitedOn: null });
    expect(await signIn(made.email)).toMatchObject({ ok: true });
    expect(await rows('SELECT exited_on FROM employment_period WHERE person_id = ?1', made.personId)).toEqual([{ exited_on: null }]);
    expect(await allReports(await ctxFor(org.admin), org.managerA.id)).toContain(made.personId);
    await expect(call(bare, 'API-309', await as(org.admin), { params: { id: made.personId } })).rejects.toMatchObject({ details: { refusal: 'person_active' } });
  });

  it('keeps a joining date that is still ahead when it deactivates, and refuses to deactivate oneself', async () => {
    const made = await add('Tech Engineer F2', { joinedOn: '2026-12-15' });
    const gone = await call<WsPeopleWritten>(bare, 'API-308', await as(org.admin), { params: { id: made.personId } });
    expect(gone.person.state).toBe('deactivated');
    expect(await rows('SELECT joined_on, exited_on FROM employment_period WHERE person_id = ?1', made.personId)).toEqual([{ joined_on: '2026-12-15', exited_on: '2026-12-15' }]);
    await call(bare, 'API-309', await as(org.admin), { params: { id: made.personId } });
    await expect(call(bare, 'API-308', await as(org.admin), { params: { id: org.admin.id } })).rejects.toMatchObject({ details: { refusal: 'deactivate_self' } });
  });

  it('will not reactivate someone who is suspended', async () => {
    const held = await addPerson('Tech Engineer F3', { suspended: true });
    await expect(call(bare, 'API-309', await as(org.admin), { params: { id: held.id } })).rejects.toMatchObject({ details: { refusal: 'person_suspended' } });
  });
});

describe('departments', () => {
  it('creates, renames, moves and gives a head, and refuses a taken name or a loop', async () => {
    const created = await call<{ department: { id: string; name: string; parent: unknown; head: unknown } }>(bare, 'API-311', await as(org.admin), { body: { name: 'Design Studio' } });
    expect(created.department).toMatchObject({ name: 'Design Studio', parent: null, head: null });
    const id = created.department.id;
    await expect(call(bare, 'API-311', await as(org.admin), { body: { name: 'design studio' } })).rejects.toMatchObject({ code: 'CONFLICT_DUPLICATE', details: { refusal: 'department_name_taken' } });

    const renamed = await call<{ department: { name: string; parent: { id: string } | null; head: { id: string } | null } }>(bare, 'API-312', await as(org.admin), {
      params: { id },
      body: { name: 'Design Studios', parentId: org.departments.a, headPersonId: org.managerA.id },
    });
    expect(renamed.department).toMatchObject({ name: 'Design Studios', parent: { id: org.departments.a, name: 'Department A' }, head: { id: org.managerA.id } });

    // the head changes on the day they were named: one open head, the first removed
    const replaced = await call<{ department: { head: { id: string } | null } }>(bare, 'API-312', await as(org.admin), { params: { id }, body: { headPersonId: org.managerB.id } });
    expect(replaced.department.head?.id).toBe(org.managerB.id);
    expect(await rows('SELECT head_person_id FROM org_unit_head WHERE org_unit_id = ?1', id)).toEqual([{ head_person_id: org.managerB.id }]);
    const cleared = await call<{ department: { head: unknown } }>(bare, 'API-312', await as(org.admin), { params: { id }, body: { headPersonId: null } });
    expect(cleared.department.head).toBeNull();

    // a department cannot sit under itself or under one of its own
    const inner = await call<{ department: { id: string } }>(bare, 'API-311', await as(org.admin), { body: { name: 'Design Research', parentId: id } });
    await expect(call(bare, 'API-312', await as(org.admin), { params: { id }, body: { parentId: inner.department.id } })).rejects.toMatchObject({ details: { refusal: 'parent_cycle' } });
    await expect(call(bare, 'API-312', await as(org.admin), { params: { id }, body: { parentId: id } })).rejects.toMatchObject({ details: { refusal: 'parent_cycle' } });
    await expect(call(bare, 'API-312', await as(org.admin), { params: { id: inner.department.id }, body: { name: 'Department A' } })).rejects.toMatchObject({ details: { refusal: 'department_name_taken' } });
    await expect(call(bare, 'API-311', await as(org.admin), { body: { name: 'Orphan', parentId: uuid() } })).rejects.toMatchObject({ details: { refusal: 'parent_not_found' } });
    await expect(call(bare, 'API-311', await as(org.admin), { body: { name: 'Headless', headPersonId: uuid() } })).rejects.toMatchObject({ details: { refusal: 'head_not_found' } });
    await expect(call(bare, 'API-312', await as(org.admin), { params: { id: uuid() }, body: { name: 'Nothing' } })).rejects.toMatchObject({ code: 'NOT_FOUND' });

    // back to the top
    const top = await call<{ department: { parent: unknown } }>(bare, 'API-312', await as(org.admin), { params: { id }, body: { parentId: null } });
    expect(top.department.parent).toBeNull();

    // the arrangement shows to the admin, not to a stranger
    const asAdmin = await call<WsPeopleDepartments>(bare, 'API-301', await as(org.admin));
    expect(asAdmin.items.find((d) => d.name === 'Design Research')?.parent).toMatchObject({ name: 'Design Studios' });
  });

  it('counts the people in a department, and a person added to it appears there', async () => {
    const before = (await call<WsPeopleDepartments>(bare, 'API-301', await as(org.admin))).items.find((d) => d.id === org.departments.b)?.peopleCount ?? 0;
    await add('Tech Engineer G1', { departmentId: org.departments.b });
    const after = (await call<WsPeopleDepartments>(bare, 'API-301', await as(org.admin))).items.find((d) => d.id === org.departments.b)?.peopleCount ?? 0;
    expect(after).toBe(before + 1);
  });
});

it('uses a bounded number of queries a request', async () => {
  const ctx = await as(org.admin);
  await call(bare, 'API-302', ctx, { query: { q: 'a' } });
  expect(ctx.budget.usage().q).toBeLessThanOrEqual(3);
  const add2 = await as(org.admin);
  await call(bare, 'API-305', add2, { body: { workEmail: 'budget.check@synthetic.example', displayName: 'Budget Check', managerId: org.managerA.id, departmentId: org.departments.a, isAdmin: true } });
  expect(add2.budget.usage().q).toBeLessThanOrEqual(8);
});

// Holes an independent review found. Each test failed before its fix.
describe('review: what a colleague may learn, and who still counts as an admin', () => {
  it('never matches a work address in the directory, so a colleague cannot test addresses letter by letter', async () => {
    const made = await call<WsPeopleAdded>(bare, 'API-305', await as(org.admin), { body: { workEmail: 'zq.hidden.address@synthetic.example', displayName: 'Tech Engineer R1' } });
    const colleague = await as(org.reportB1);
    expect((await call<WsPeopleDirectory>(bare, 'API-300', colleague, { query: { q: 'zq.hidden' } })).items).toEqual([]);
    expect((await call<WsPeopleDirectory>(bare, 'API-300', colleague, { query: { q: 'zq' } })).total).toBe(0);
    // by name, as everyone may
    expect((await call<WsPeopleDirectory>(bare, 'API-300', colleague, { query: { q: 'Tech Engineer R1' } })).items.map((p) => p.id)).toEqual([made.personId]);
    // the admin table, which shows addresses anyway, still finds them by address
    expect((await roster({ q: 'zq.hidden' })).items.map((p) => p.id)).toEqual([made.personId]);
  });

  it('does not name a manager who has left to a colleague, in the directory or on a page', async () => {
    const manager = await add('Tech Manager R2');
    const report = await add('Tech Engineer R3', { managerId: manager.personId });
    await call(bare, 'API-308', await as(org.admin), { params: { id: manager.personId } });

    const colleague = await as(org.reportB1);
    const listed = await call<WsPeopleDirectory>(bare, 'API-300', colleague, { query: { q: 'Tech Engineer R3' } });
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]?.manager).toBeNull();
    const page = await call<WsPeoplePerson>(bare, 'API-303', colleague, { params: { id: report.personId } });
    expect(page.manager).toBeNull();
    expect(JSON.stringify([listed, page])).not.toContain(manager.personId);
    // the admin sees the line as it stands, so they can change it
    expect((await call<WsPeoplePerson>(bare, 'API-303', await as(org.admin), { params: { id: report.personId } })).manager?.id).toBe(manager.personId);
  });

  it('grants the admin role again after it was removed', async () => {
    const made = await add('Tech Admin R4');
    for (const admin of [true, false, true]) {
      const written = await call<WsPeopleWritten>(bare, 'API-307', await as(org.admin), { params: { id: made.personId }, body: { admin } });
      expect(written.person.isAdmin).toBe(admin);
    }
    await call(bare, 'API-307', await as(org.admin), { params: { id: made.personId }, body: { admin: false } });
  });

  it('does not count an admin who cannot sign in today (joining date ahead, or sign-in disabled) as the other admin', async () => {
    // HR Admin A alone holds the role from here on
    await rows(`UPDATE role_grant SET state = 'revoked', version = version + 1 WHERE role = 'hr_admin' AND state = 'active' AND person_id <> ?1`, org.admin.id);
    const removeSelf = async () => call(bare, 'API-307', await as(org.admin), { params: { id: org.admin.id }, body: { admin: false } });

    const later = await add('Tech Admin R5', { isAdmin: true, joinedOn: '2027-01-15' });
    expect(await signIn(later.email)).toMatchObject({ ok: false, outcome: 'pre_joining' });
    await expect(removeSelf()).rejects.toMatchObject({ details: { refusal: 'last_admin' } });

    const locked = await add('Tech Admin R6', { isAdmin: true });
    expect(await signIn(locked.email)).toMatchObject({ ok: true });
    await rows(`UPDATE identity_link SET state = 'disabled', disabled_at = ?2, version = version + 1 WHERE person_id = ?1`, locked.personId, NOW);
    await expect(removeSelf()).rejects.toMatchObject({ details: { refusal: 'last_admin' } });
    expect((await adminOf(org.admin.id)).isAdmin).toBe(true);
  });

  it('does not let the last admin who can sign in move their own joining date ahead', async () => {
    await rows(`UPDATE role_grant SET state = 'revoked', version = version + 1 WHERE role = 'hr_admin' AND state = 'active' AND person_id <> ?1`, org.admin.id);
    await expect(call(bare, 'API-306', await as(org.admin), { params: { id: org.admin.id }, body: { joinedOn: '2027-02-01' } })).rejects.toMatchObject({
      details: { refusal: 'last_admin' },
    });
    expect((await adminOf(org.admin.id)).joinedOn).not.toBe('2027-02-01');
    // a joining date ahead is fine for someone who is not an admin
    const made = await add('Tech Engineer R7');
    expect((await call<WsPeopleWritten>(bare, 'API-306', await as(org.admin), { params: { id: made.personId }, body: { joinedOn: '2027-02-01' } })).person.joinedOn).toBe('2027-02-01');
  });

  it('takes a long search, and one made of wildcard characters, as text', async () => {
    const colleague = await as(org.reportB1);
    expect((await call<WsPeopleDirectory>(bare, 'API-300', colleague, { query: { q: 'x'.repeat(80) } })).items).toEqual([]);
    expect((await call<WsPeopleDirectory>(bare, 'API-300', colleague, { query: { q: '%_'.repeat(40) } })).items).toEqual([]);
    expect((await roster({ q: '\\%_'.repeat(26) })).items).toEqual([]);
  });
});
