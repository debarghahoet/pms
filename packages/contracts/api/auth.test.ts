import { describe, expect, it } from 'vitest';
import { CallbackQuery, LoginQuery, NoAccessQuery, ReasonBody, ReturnPath, SIGN_IN_OUTCOMES, StepUpQuery } from './auth.ts';

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, v: unknown) => schema.safeParse(v).success;

describe('ReturnPath (08 §8.2: a same-origin path)', () => {
  it('accepts paths on this site', () => {
    for (const p of ['/', '/tasks', '/check-ins/3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b/edit', '/team?status=overdue', '/me#ratings', '/a/'.padEnd(512, 'x')]) {
      expect(ok(ReturnPath, p), p).toBe(true);
    }
  });

  it('refuses anything a browser could take to another site', () => {
    const refused = [
      '//other.example/x', // protocol-relative
      '/\\other.example/x', // read as '//' by browsers
      '/a\\b',
      'https://other.example/',
      'javascript:alert(1)',
      'tasks',
      '',
      ' /tasks',
      '/a b',
      '/a\tb',
      '/\u0000',
      '/a\u007f',
      '/'.padEnd(513, 'x'),
    ];
    for (const p of refused) expect(ok(ReturnPath, p), JSON.stringify(p)).toBe(false);
  });

  it('is optional on sign-in and step-up, and nothing else is accepted', () => {
    for (const q of [LoginQuery, StepUpQuery]) {
      expect(ok(q, {})).toBe(true);
      expect(ok(q, { return: '/me' })).toBe(true);
      expect(ok(q, { return: '//other.example' })).toBe(false);
      expect(ok(q, { next: '/me' })).toBe(false);
    }
  });
});

describe('CallbackQuery (API-002)', () => {
  it('takes a code or an error, never both or neither', () => {
    expect(ok(CallbackQuery, { state: 's1', code: 'c1' })).toBe(true);
    expect(ok(CallbackQuery, { state: 's1', error: 'access_denied' })).toBe(true);
    expect(ok(CallbackQuery, { state: 's1', code: 'c1', error: 'access_denied' })).toBe(false);
    expect(ok(CallbackQuery, { state: 's1' })).toBe(false);
    expect(ok(CallbackQuery, { code: 'c1' })).toBe(false);
  });

  it("drops the identity provider's own parameters", () => {
    expect(CallbackQuery.parse({ state: 's1', code: 'c1', scope: 'openid email', authuser: '0', prompt: 'none' })).toEqual({ state: 's1', code: 'c1' });
  });
});

describe('Sign-in outcomes (09 §4.1)', () => {
  it('names one page per outcome, and only those', () => {
    for (const reason of Object.keys(SIGN_IN_OUTCOMES)) expect(ok(NoAccessQuery, { reason }), reason).toBe(true);
    // 08 §8.2's internal refusals map onto outcomes; they never reach the page by name.
    for (const reason of ['identity_ambiguous', 'email_mismatch', 'exited', '']) expect(ok(NoAccessQuery, { reason }), reason).toBe(false);
  });
});

describe('ReasonBody (API-076 to API-078)', () => {
  it('takes a key-shaped reason code', () => {
    expect(ok(ReasonBody, { reasonCode: 'suspected_compromise' })).toBe(true);
    expect(ok(ReasonBody, { reasonCode: 'Suspected compromise' })).toBe(false);
    expect(ok(ReasonBody, {})).toBe(false);
    expect(ok(ReasonBody, { reasonCode: 'other', note: 'free text' })).toBe(false);
  });
});
