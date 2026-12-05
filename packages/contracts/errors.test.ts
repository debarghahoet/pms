// The SPA's copy of the error codes against the Worker's (08 §7.2). Test-only import of layer 0.
import { AppError, ERROR_CODES, toErrorBody } from '@pms/platform/errors';
import { describe, expect, it } from 'vitest';
import { API_ERROR_CODES, API_ERROR_STATUS, ApiErrorBody } from './errors.ts';

describe('API error envelope', () => {
  it("has platform's codes, with the same HTTP statuses", () => {
    expect([...API_ERROR_CODES].sort()).toEqual(Object.keys(ERROR_CODES).sort());
    for (const code of API_ERROR_CODES) expect(API_ERROR_STATUS[code], code).toBe(ERROR_CODES[code].status);
  });

  it('parses every body the Worker builds', () => {
    for (const code of API_ERROR_CODES) {
      const body = toErrorBody(new AppError(code, { details: { guard: 'not_draft' } }), 'req-1');
      expect(ApiErrorBody.safeParse(body).success, code).toBe(true);
    }
  });

  it('refuses a body that is not the envelope', () => {
    const ok = { error: { code: 'NOT_FOUND', message: 'This could not be found.', requestId: 'req-1' } };
    expect(ApiErrorBody.safeParse(ok).success).toBe(true);
    expect(ApiErrorBody.safeParse({ error: { ...ok.error, code: 'IDEMPOTENT_REPLAY' } }).success).toBe(false);
    expect(ApiErrorBody.safeParse({ error: { ...ok.error, requestId: '' } }).success).toBe(false);
    expect(ApiErrorBody.safeParse({ error: { ...ok.error, stack: 'at x' } }).success).toBe(false);
    expect(ApiErrorBody.safeParse({ message: 'not found' }).success).toBe(false);
  });
});
