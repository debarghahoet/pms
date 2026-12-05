import { describe, expect, it } from 'vitest';
import { AppError, CLASS_POLICY, ERROR_CODES, type ErrorCode, isAppError, toAppError, toErrorBody } from './index';

describe('platform/errors', () => {
  it('maps every §7.2 code to its HTTP status', () => {
    const statuses: Record<ErrorCode, number> = {
      VALIDATION_FAILED: 400,
      UNAUTHENTICATED: 401,
      SESSION_ENDED: 401,
      STEP_UP_REQUIRED: 401,
      FORBIDDEN: 403,
      NOT_FOUND: 404,
      CONFLICT_STALE: 409,
      CONFLICT_STATE: 409,
      CONFLICT_DUPLICATE: 409,
      WINDOW_CLOSED: 409,
      PAYLOAD_TOO_LARGE: 413,
      GUARDRAIL_WARN: 422,
      GUARDRAIL_BLOCK: 422,
      REASON_REQUIRED: 422,
      RATE_LIMITED: 429,
      INTERNAL: 500,
      UPSTREAM_UNAVAILABLE: 502,
      QUOTA_EXHAUSTED: 503,
      QUOTA_BULK_REFUSED: 503,
      MAINTENANCE: 503,
      READ_ONLY_MODE: 503,
    };
    for (const [code, status] of Object.entries(statuses)) {
      expect(new AppError(code as ErrorCode).status, code).toBe(status);
    }
    expect(Object.keys(ERROR_CODES).sort()).toEqual(Object.keys(statuses).sort());
  });

  it('classes the codes as §15.3 does, with its log levels and job retries', () => {
    const byClass = (cls: string) => Object.entries(ERROR_CODES).filter(([, s]) => s.class === cls).map(([c]) => c).sort();
    expect(byClass('client')).toEqual(['GUARDRAIL_BLOCK', 'GUARDRAIL_WARN', 'PAYLOAD_TOO_LARGE', 'REASON_REQUIRED', 'VALIDATION_FAILED']);
    expect(byClass('access')).toEqual(['FORBIDDEN', 'NOT_FOUND', 'SESSION_ENDED', 'STEP_UP_REQUIRED', 'UNAUTHENTICATED']);
    expect(byClass('conflict')).toEqual(['CONFLICT_DUPLICATE', 'CONFLICT_STALE', 'CONFLICT_STATE', 'WINDOW_CLOSED']);
    expect(byClass('capacity')).toEqual(['MAINTENANCE', 'QUOTA_BULK_REFUSED', 'QUOTA_EXHAUSTED', 'RATE_LIMITED', 'READ_ONLY_MODE']);
    expect(byClass('upstream')).toEqual(['UPSTREAM_UNAVAILABLE']);
    expect(byClass('bug')).toEqual(['INTERNAL']);
    expect(CLASS_POLICY.conflict).toEqual({ log: 'info', jobRetry: 'no' });
    expect(CLASS_POLICY.capacity).toEqual({ log: 'warn', jobRetry: 'after_reset' });
    expect(CLASS_POLICY.upstream).toEqual({ log: 'warn', jobRetry: 'backoff' });
    expect(CLASS_POLICY.bug).toEqual({ log: 'error', jobRetry: 'once' });
  });

  it('builds the one LL-18 body shape', () => {
    const err = new AppError('CONFLICT_STATE', { details: { guard: 'not_draft' }, reason: 'internal_only' });
    expect(toErrorBody(err, 'rid-1')).toEqual({
      error: { code: 'CONFLICT_STATE', message: ERROR_CODES.CONFLICT_STATE.message, requestId: 'rid-1', details: { guard: 'not_draft' } },
    });
    expect(JSON.stringify(toErrorBody(err, 'rid-1'))).not.toContain('internal_only');
    expect(toErrorBody(new AppError('NOT_FOUND'), 'rid-2')).toEqual({
      error: { code: 'NOT_FOUND', message: ERROR_CODES.NOT_FOUND.message, requestId: 'rid-2' },
    });
  });

  it('never returns detail for INTERNAL', () => {
    const body = toErrorBody(new AppError('INTERNAL', { details: { sql: 'SELECT secret' } }), 'rid-3');
    expect(body.error.details).toBeUndefined();
  });

  it('keeps data out of the message and the stack’s first line', () => {
    const err = new AppError('VALIDATION_FAILED', { details: { field: 'x' } });
    expect(err.message).toBe('VALIDATION_FAILED');
    expect(err.stack?.split('\n')[0]).toBe('AppError: VALIDATION_FAILED');
  });

  it('turns anything unexpected into INTERNAL and keeps the original as cause', () => {
    const original = new TypeError('boom');
    const wrapped = toAppError(original);
    expect(wrapped.code).toBe('INTERNAL');
    expect(wrapped.reason).toBe('unhandled');
    expect(wrapped.cause).toBe(original);
    const own = new AppError('FORBIDDEN');
    expect(toAppError(own)).toBe(own);
    expect(isAppError(own)).toBe(true);
    expect(isAppError(original)).toBe(false);
    expect(own.errorClass).toBe('access');
  });
});
