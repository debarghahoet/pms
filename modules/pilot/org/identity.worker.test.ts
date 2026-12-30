// Identity round 2 (owner, 30 Dec): people without a company address exist and cannot sign in, no mail goes to them, an
// address can be fixed before the first sign-in, refused sign-ins of known people are kept for HR admins (API-416), and an
// admin can reset a Google sign-in (API-417). Synthetic people only.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PilotKekaMismatches, PilotSigninAttention, WsPeopleAdded, WsPeopleWritten } from '@pms/contracts/api';
import { googleSignIn, type IdentityClaims } from '@pms/access';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { uuid } from '@pms/platform/ids';
import { type MailMessage, type MailSender, peopleEndpointsWith, WORKSPACE_ENDPOINTS } from '@pms/workspace';
import { call, createTestOrg, rows, type TestOrg } from '../../workspace/core/testkit.ts';
import { notify } from '../notify/notify.ts';
import { flushOutbox } from '../notify/email.ts';
import { pilotOrgEndpoints } from './endpoints.ts';
import { resetKekaTokenCache } from './keka-client.ts';
import { fakeKeka, KEKA_ENV, kekaEmployee } from './keka-fakes.ts';

const NOW = '2026-12-09T05:30:00.000Z' as IsoInstant;
const PERSONAL = 'personal.a@elsewhere.test';
let org: TestOrg;
const sent: MailMessage[] = [];
const sender: MailSender = {
  send: async (message) => {
    sent.push(message);
    return true;
  },
};
const people = peopleEndpointsWith({ mailer: () => sender });

beforeAll(async () => {
  org = await createTestOrg();
});

const pilot = async (who: Parameters<TestOrg['ctx']>[0] = org.admin) => {
  const ctx = await org.ctx(who);
  return { ...ctx, env: { ...ctx.env, PRODUCT: 'pilot' } };
};
const add = async (label: string, workEmail: string, extra: Record<string, unknown> = {}) =>
  call<WsPeopleAdded>(people, 'API-305', await pilot(), { body: { workEmail, displayName: label, ...extra } });
const update = async (id: string, body: Record<string, unknown>) => call<WsPeopleWritten>(people, 'API-306', await pilot(), { params: { id }, body });
const attention = async () => call<PilotSigninAttention>(pilotOrgEndpoints, 'API-416', await pilot());
const reset = async (personId: string) => call<{ ok: true }>(pilotOrgEndpoints, 'API-417', await pilot(), { params: { personId } });
const row = async (id: string) => (await call<{ person: WsPeopleWritten['person'] }>(WORKSPACE_ENDPOINTS, 'API-304', await pilot(), { params: { id } })).person;

const claims = (email: string, sub: string): IdentityClaims => ({ sub, email, emailVerified: true, hd: 'synthetic.example', nonce: null, iat: 0, authTime: null, amr: null, name: null }) as IdentityClaims;
let attempt = 0;
const DOMAINS = ['synthetic.example'];
const signIn = (email: string, sub: string) =>
  googleSignIn(env.DB, claims(email, sub), { sessionIdHash: (attempt += 1).toString(16).padStart(64, '0'), now: NOW, origin: { requestId: uuid(), ipPrefix: '192.0.2.0/24', uaHash: 'a'.repeat(64) } }, new Budget(REQUEST_LIMITS), DOMAINS);
const problems = async (id: string) => (await rows<{ reason: string }>('SELECT reason FROM pilot_signin_problem WHERE person_id = ?1 ORDER BY reason', id)).map((r) => r.reason);

describe('a person without a company address', () => {
  it('is added by hand with no mail, is listed for HR admins only, and cannot be invited', async () => {
    const before = sent.length;
    const made = await add('Personal A', PERSONAL);
    expect(sent).toHaveLength(before);
    expect(made.invitation.sendState).toBe('not_configured');
    expect(await row(made.personId)).toMatchObject({ canSignIn: false, signedInBefore: false, state: 'invited' });
    expect((await attention()).cannotSignIn).toContainEqual({ personId: made.personId, name: 'Personal A', email: PERSONAL });
    await expect(call(people, 'API-310', await pilot(), { params: { id: made.personId } })).rejects.toMatchObject({ details: { refusal: 'no_company_address' } });
    expect(sent).toHaveLength(before);
    for (const who of [org.managerA, org.head]) await expect(call(pilotOrgEndpoints, 'API-416', await pilot(who))).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('gets an invitation when their address is a company one', async () => {
    const before = sent.length;
    await add('Company A', 'company.a@synthetic.example');
    expect(sent).toHaveLength(before + 1);
  });

  it('gets the in-app item and no email', async () => {
    const made = await add('Personal B', 'personal.b@elsewhere.test');
    for (const personId of [made.personId, org.reportA1.id]) {
      await notify(env.DB, { personId, kind: 'self_feedback_asked', dedupeKey: `sf_asked:${personId}`, subjectId: personId }, NOW);
    }
    const delivered: string[] = [];
    await flushOutbox({ DB: env.DB, ENVIRONMENT: 'staging', MAIL_SEND: 'on', MAIL_ALLOWLIST: `personal.b@elsewhere.test,${org.reportA1.email}`, SMTP_HOST: 'smtp.synthetic.example', SMTP_PORT: '465', SMTP_USERNAME: 'sender', SMTP_PASSWORD: 'not-a-real-password', SMTP_FROM: 'pms@synthetic.example' } as never, NOW, {
      deliver: async (message) => {
        delivered.push(message.to);
        return { ok: true };
      },
    });
    expect(delivered).not.toContain('personal.b@elsewhere.test');
    expect(await rows('SELECT status, last_error_code FROM notification WHERE recipient_person_id = ?1', made.personId)).toEqual([{ status: 'suppressed', last_error_code: 'no_company_address' }]);
    expect(await rows('SELECT 1 FROM pilot_notification WHERE person_id = ?1', made.personId)).toHaveLength(1);
  });

  it('is still refused by the full product', async () => {
    await expect(call(people, 'API-305', await org.ctx(org.admin), { body: { workEmail: 'full@elsewhere.test', displayName: 'Full' } })).rejects.toMatchObject({ details: { refusal: 'email_domain_not_allowed' } });
  });

  it('is brought in from Keka, as a member or a manager above one, and reported once', async () => {
    await env.DB.prepare(`UPDATE org_unit SET name = 'Engineering', hr_system_id = 'kd-Engineering', version = version + 1 WHERE id = ?1`).bind(org.departments.a).run();
    resetKekaTokenCache();
    const keka = fakeKeka();
    keka.departments = [{ id: 'kd-Engineering', name: 'Engineering', parentId: null, isArchived: false }];
    keka.list = [
      kekaEmployee('I-BOSS', { department: 'Leadership', email: 'boss@elsewhere.test' }),
      kekaEmployee('I-MEMBER', { department: 'Engineering', email: 'member@elsewhere.test', reportsTo: 'I-BOSS' }),
    ];
    for (const e of keka.list) keka.employees.set(String(e.id), e);
    vi.stubGlobal('fetch', keka.fetch);
    const run = async () => {
      const ctx = await pilot();
      return call(pilotOrgEndpoints, 'API-413', { ...ctx, env: { ...ctx.env, ...KEKA_ENV } }, { body: {} });
    };
    const invited = sent.length;
    await run();
    const found = await rows<{ id: string; hr_system_id: string }>(`SELECT id, hr_system_id FROM person WHERE hr_system_id LIKE 'I-%' ORDER BY hr_system_id`);
    expect(found.map((p) => p.hr_system_id)).toEqual(['I-BOSS', 'I-MEMBER']);
    const open = async () => (await call<PilotKekaMismatches>(pilotOrgEndpoints, 'API-415', await pilot())).items.filter((m) => m.kind === 'no_company_address').map((m) => m.hrSystemId).sort();
    expect(await open()).toEqual(['I-BOSS', 'I-MEMBER']);
    await run();
    expect(await open()).toEqual(['I-BOSS', 'I-MEMBER']);
    expect(sent).toHaveLength(invited);

    // a company address given here before their first sign-in: they can sign in, and Keka's now differs
    const member = found[1]!.id;
    await update(member, { workEmail: 'member@synthetic.example' });
    expect(await open()).toEqual(['I-BOSS']);
    await run();
    const kinds = (await call<PilotKekaMismatches>(pilotOrgEndpoints, 'API-415', await pilot())).items.filter((m) => m.personId === member).map((m) => m.kind);
    expect(kinds).toEqual(['email_differs']);
    // and once Keka has it too, that clears
    (keka.list[1] as Record<string, unknown>).email = 'member@synthetic.example';
    keka.employees.set('I-MEMBER', keka.list[1]!);
    await run();
    expect((await call<PilotKekaMismatches>(pilotOrgEndpoints, 'API-415', await pilot())).items.filter((m) => m.personId === member)).toEqual([]);
    vi.unstubAllGlobals();
  });
});

describe('the address before the first sign-in', () => {
  it('can be fixed, is lower-cased, unique and audited, and then they sign in', async () => {
    const made = await add('Personal C', 'personal.c@elsewhere.test');
    await expect(update(made.personId, { workEmail: org.reportA1.email })).rejects.toMatchObject({ details: { refusal: 'email_in_use' } });
    const { person } = await update(made.personId, { workEmail: 'Fixed.C@Synthetic.Example' });
    expect(person).toMatchObject({ workEmail: 'fixed.c@synthetic.example', canSignIn: true });
    // nothing was ever sent to the personal address, so there is no invitation to misread as "email isn't set up"
    expect(person.invitation).toBeNull();
    expect(await rows(`SELECT 1 FROM audit_event WHERE subject_person_ref = (SELECT ref FROM person_ref WHERE person_id = ?1) AND action = 'people.update'`, made.personId)).toHaveLength(1);
    expect((await attention()).cannotSignIn.map((p) => p.personId)).not.toContain(made.personId);
    expect(await signIn('fixed.c@synthetic.example', 'sub-c')).toEqual({ ok: true });
    await expect(update(made.personId, { workEmail: 'again.c@synthetic.example' })).rejects.toMatchObject({ details: { refusal: 'email_locked' } });
  });

  it('carries a name that was only the address, and the full product never changes it', async () => {
    const made = await add('unnamed@elsewhere.test', 'unnamed@elsewhere.test');
    expect((await update(made.personId, { workEmail: 'named@synthetic.example' })).person.displayName).toBe('named@synthetic.example');
    await expect(call(people, 'API-306', await org.ctx(org.admin), { params: { id: made.personId }, body: { workEmail: 'other@synthetic.example' } })).rejects.toMatchObject({ details: { refusal: 'email_locked' } });
    for (const who of [org.managerA, org.head]) await expect(call(people, 'API-306', await pilot(who), { params: { id: made.personId }, body: { workEmail: 'x@synthetic.example' } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('what a personal address cannot do', () => {
  it('is refused when the address is not a well-formed one', async () => {
    const made = await add('Personal D', 'personal.d@elsewhere.test');
    for (const bad of ['first last@synthetic.example', 'name@company', 'x@', '@synthetic.example', 'a@b@synthetic.example']) {
      await expect(update(made.personId, { workEmail: bad }), bad).rejects.toMatchObject({ code: 'VALIDATION_FAILED', details: { refusal: 'email_invalid', fields: ['workEmail'] } });
    }
    expect((await row(made.personId)).workEmail).toBe('personal.d@elsewhere.test');
  });

  it('does not count as the admin who keeps the site reachable', async () => {
    const made = await add('Personal Admin', 'personal.admin@elsewhere.test', { isAdmin: true });
    const guard = async (id: string, admin: boolean) => call(people, 'API-307', await pilot(), { params: { id }, body: { admin } });
    await expect(guard(org.admin.id, false)).rejects.toMatchObject({ details: { refusal: 'last_admin' } });
    await expect(call(people, 'API-308', await pilot(made.personId), { params: { id: org.admin.id } })).rejects.toMatchObject({ details: { refusal: 'last_admin' } });
    // nor may the last admin with a company address be moved off it
    const other = (await add('Company Admin', 'company.admin@synthetic.example', { isAdmin: true })).personId;
    const asOther = async () => pilot(other);
    await call(people, 'API-307', await asOther(), { params: { id: org.admin.id }, body: { admin: false } });
    await expect(call(people, 'API-306', await asOther(), { params: { id: other }, body: { workEmail: 'moved@elsewhere.test' } })).rejects.toMatchObject({ details: { refusal: 'last_admin' } });
    await call(people, 'API-307', await asOther(), { params: { id: org.admin.id }, body: { admin: true } });
    await guard(made.personId, false);
    await guard(other, false);
  });

  it('cannot sign in even when Google puts the account in a company organisation', async () => {
    const made = await add('Personal E', 'personal.e@elsewhere.test');
    expect(await signIn('personal.e@elsewhere.test', 'sub-e')).toEqual({ ok: false, outcome: 'no_access' });
    expect(await rows('SELECT state, google_sub FROM identity_link WHERE person_id = ?1', made.personId)).toEqual([{ state: 'unbound', google_sub: null }]);
  });

  it('is found by their address only by HR admins', async () => {
    const made = await add('Card Holder', 'quiet.address@elsewhere.test');
    const search = async (who: Parameters<TestOrg['ctx']>[0], q: string) =>
      (await call<{ items: { id: string }[] }>(WORKSPACE_ENDPOINTS, 'API-341', await pilot(who), { query: { q } })).items.map((p) => p.id);
    expect(await search(org.reportA1, 'quiet.address@e')).toEqual([]);
    expect(await search(org.reportA1, 'card')).toEqual([made.personId]);
    expect(await search(org.admin, 'quiet.address@e')).toEqual([made.personId]);
    expect(await search(org.reportA1, org.reportA2.email)).toEqual([org.reportA2.id]);
  });

  it('keeps a renamed Google address for HR, with no reset offered that would not help', async () => {
    const who = org.reportA1;
    expect(await signIn(who.email, 'sub-renamed')).toEqual({ ok: true });
    expect((await signIn('now.another@synthetic.example', 'sub-renamed')).ok).toBe(false);
    expect(await row(who.id)).toMatchObject({ signInResettable: false });
    expect((await signIn(who.email, 'sub-second')).ok).toBe(false);
    expect(await row(who.id)).toMatchObject({ signInResettable: true });
    await reset(who.id);
    expect(await problems(who.id)).toEqual(['email_mismatch']);
    expect(await row(who.id)).toMatchObject({ signInResettable: false });
    await env.DB.prepare('DELETE FROM pilot_signin_problem WHERE person_id = ?1').bind(who.id).run();
  });
});

describe('refused sign-ins and the reset', () => {
  it('keeps one item per person and reason, clears it on the next sign-in, and never stores an unknown address', async () => {
    const who = org.reportA2;
    expect(await signIn(who.email, 'sub-a2')).toEqual({ ok: true });
    expect((await signIn(who.email, 'sub-other')).ok).toBe(false);
    expect((await signIn(who.email, 'sub-other')).ok).toBe(false);
    expect((await signIn('renamed@synthetic.example', 'sub-a2')).ok).toBe(false);
    expect((await signIn('nobody@synthetic.example', 'sub-nobody')).ok).toBe(false);
    expect(await problems(who.id)).toEqual(['email_mismatch', 'identity_ambiguous']);
    expect(await rows('SELECT 1 FROM pilot_signin_problem')).toHaveLength(2);
    expect((await attention()).problems.map((p) => [p.personId, p.reason]).sort()).toEqual([[who.id, 'email_mismatch'], [who.id, 'identity_ambiguous']]);
    expect(await signIn(who.email, 'sub-a2')).toEqual({ ok: true });
    expect(await problems(who.id)).toEqual([]);
  });

  it('resets the link so the next account binds, ends their sessions, audits it and keeps the address fixed', async () => {
    const who = org.reportB1;
    expect(await signIn(who.email, 'sub-old')).toEqual({ ok: true });
    expect((await signIn(who.email, 'sub-new')).ok).toBe(false);
    expect(await problems(who.id)).toEqual(['identity_ambiguous']);
    for (const actor of [org.managerB, who]) await expect(call(pilotOrgEndpoints, 'API-417', await pilot(actor), { params: { personId: who.id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const viewing = { ...(await pilot()), viewAs: { byPersonId: org.admin.id } } as never;
    await expect(call(pilotOrgEndpoints, 'API-417', viewing, { params: { personId: who.id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect(await reset(who.id)).toEqual({ ok: true });
    expect(await rows('SELECT state, google_sub, bound_email FROM identity_link WHERE person_id = ?1', who.id)).toEqual([{ state: 'unbound', google_sub: null, bound_email: null }]);
    expect(await rows('SELECT 1 FROM session WHERE person_id = ?1', who.id)).toEqual([]);
    expect(await problems(who.id)).toEqual([]);
    expect(await rows(`SELECT 1 FROM audit_event WHERE subject_person_ref = ?1 AND action = 'people.update'`, who.ref)).toHaveLength(1);
    expect(await row(who.id)).toMatchObject({ state: 'active', signedInBefore: true });
    await expect(update(who.id, { workEmail: 'taken.over@synthetic.example' })).rejects.toMatchObject({ details: { refusal: 'email_locked' } });
    expect(await signIn(who.email, 'sub-new')).toEqual({ ok: true });
    expect(await rows('SELECT state, google_sub FROM identity_link WHERE person_id = ?1', who.id)).toEqual([{ state: 'active', google_sub: 'sub-new' }]);
  });

  it('never reopens a disabled link, and restores a missing one', async () => {
    const who = org.managerA;
    await env.DB.prepare(`UPDATE identity_link SET state = 'disabled', version = version + 1 WHERE person_id = ?1`).bind(who.id).run();
    await expect(reset(who.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await env.DB.prepare('DELETE FROM identity_link WHERE person_id = ?1').bind(who.id).run();
    expect((await signIn(who.email, 'sub-mgr')).ok).toBe(false);
    expect(await problems(who.id)).toEqual(['link_missing']);
    await reset(who.id);
    expect(await signIn(who.email, 'sub-mgr')).toEqual({ ok: true });
  });
});
