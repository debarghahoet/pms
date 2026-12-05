import { describe, expect, it } from 'vitest';
import {
  PERSONA_ENDPOINTS,
  PERSONA_SIGN_IN_AUDIT_ACTION,
  Persona,
  PersonaList,
  PersonaRefusal,
  PersonaSignInAuditDetails,
  PersonaSignInBody,
  PersonaStepUpQuery,
} from './persona.ts';

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, v: unknown) => schema.safeParse(v).success;

const engineer = { key: 'tech_engineer', label: 'Tech Engineer 07', team: 'tech', roles: [] };
const hrAdmin = { key: 'hr_admin_a', label: 'HR Admin A', team: 'hr_and_admin', roles: ['hr_admin'] };
const login = { key: 'tech_engineer', accessCode: 'x', mode: 'login' };

describe('Persona list (API-163)', () => {
  it('lists personas by key, role label, area and granted roles, which may be none', () => {
    expect(ok(Persona, engineer)).toBe(true);
    expect(ok(Persona, hrAdmin)).toBe(true);
    expect(ok(PersonaList, { items: [engineer, hrAdmin], googleSignIn: false })).toBe(true);
  });

  it('carries nothing that identifies the person behind a persona', () => {
    for (const extra of [{ personId: '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b' }, { employeeNumber: 'E0007' }, { email: 'not sent' }]) {
      expect(ok(Persona, { ...engineer, ...extra }), Object.keys(extra)[0]).toBe(false);
    }
  });

  it('refuses unknown areas and roles, repeats, and a list without the Google flag', () => {
    expect(ok(Persona, { ...engineer, team: 'sales' })).toBe(false);
    expect(ok(Persona, { ...engineer, roles: ['data_steward'] })).toBe(false); // D10
    expect(ok(Persona, { ...hrAdmin, roles: ['hr_admin', 'hr_admin'] })).toBe(false);
    expect(ok(Persona, { ...engineer, key: 'Tech Engineer' })).toBe(false);
    expect(ok(Persona, { ...engineer, label: '' })).toBe(false);
    expect(ok(PersonaList, { items: [engineer, engineer], googleSignIn: false })).toBe(false);
    expect(ok(PersonaList, { items: [engineer] })).toBe(false);
  });
});

describe('Persona sign-in (API-164)', () => {
  it('signs in or steps up by key and code, with an optional return path', () => {
    expect(ok(PersonaSignInBody, login)).toBe(true);
    expect(ok(PersonaSignInBody, { ...login, mode: 'step_up', returnTo: '/admin/people' })).toBe(true);
  });

  it('takes any code of 1 to 256 characters, so a short wrong code gets the same 401 as any other', () => {
    expect(ok(PersonaSignInBody, { ...login, accessCode: 'x'.repeat(256) })).toBe(true);
    expect(ok(PersonaSignInBody, { ...login, accessCode: '' })).toBe(false);
    expect(ok(PersonaSignInBody, { ...login, accessCode: 'x'.repeat(257) })).toBe(false);
  });

  it('never takes a person id, another mode or a path off this site', () => {
    expect(ok(PersonaSignInBody, { ...login, personId: '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b' })).toBe(false);
    expect(ok(PersonaSignInBody, { ...login, mode: 'google' })).toBe(false);
    expect(ok(PersonaSignInBody, { ...login, returnTo: '//other.example/x' })).toBe(false);
    const noCode: Record<string, unknown> = { ...login };
    delete noCode['accessCode'];
    expect(ok(PersonaSignInBody, noCode)).toBe(false);
  });

  it("refuses with the eligibility check's outcome pages only (09 §4.1)", () => {
    for (const outcome of ['no_access', 'pre_joining', 'suspended']) expect(ok(PersonaRefusal, { outcome }), outcome).toBe(true);
    // No Google account, no identity link; the lock, the quota and the limit keep their own codes.
    for (const outcome of ['work_account', 'unmatched', 'locked', 'paused', 'too_many_attempts', 'failed']) {
      expect(ok(PersonaRefusal, { outcome }), outcome).toBe(false);
    }
  });

  it("sends a persona session's step-up to the form for that persona", () => {
    expect(ok(PersonaStepUpQuery, { persona: 'hr_admin_a', return: '/admin/people' })).toBe(true);
    expect(ok(PersonaStepUpQuery, { return: '/admin/people' })).toBe(false);
  });

  it('audits under its own action, with the persona and the mode only', () => {
    expect(PERSONA_SIGN_IN_AUDIT_ACTION).toBe('auth.persona_sign_in');
    expect(ok(PersonaSignInAuditDetails, { persona: 'hr_admin_a', mode: 'step_up' })).toBe(true);
    expect(ok(PersonaSignInAuditDetails, { persona: 'hr_admin_a', mode: 'login', accessCode: 'x' })).toBe(false);
  });

  it('marks both routes staging-only', () => {
    for (const e of Object.values(PERSONA_ENDPOINTS)) expect(e.stagingOnly, e.id).toBe(true);
  });
});
