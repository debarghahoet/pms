// The API error envelope (08 §7.2, LL-18). The SPA can't import @pms/platform (layer 0, server side), so the codes
// and their HTTP statuses are restated here; errors.test.ts holds them equal to platform's ERROR_CODES.
import { z } from 'zod';

export const API_ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'SESSION_ENDED',
  'STEP_UP_REQUIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT_STALE',
  'CONFLICT_STATE',
  'CONFLICT_DUPLICATE',
  'WINDOW_CLOSED',
  'PAYLOAD_TOO_LARGE',
  'GUARDRAIL_WARN',
  'GUARDRAIL_BLOCK',
  'REASON_REQUIRED',
  'RATE_LIMITED',
  'INTERNAL',
  'UPSTREAM_UNAVAILABLE',
  'QUOTA_EXHAUSTED',
  'QUOTA_BULK_REFUSED',
  'MAINTENANCE',
  'READ_ONLY_MODE',
] as const;
export const ApiErrorCode = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

/** 08 §7.2's HTTP status for each code. */
export const API_ERROR_STATUS: Readonly<Record<ApiErrorCode, number>> = {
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

/**
 * Every error body (08 §7.2). `message` is plain English the SPA shows or replaces. `details` carries zod field
 * paths, a guard's name (`details.guard` on CONFLICT_STATE), guardrail counts, or the current resource on a 409;
 * INTERNAL never has any.
 */
export const ApiErrorBody = z.strictObject({
  error: z.strictObject({
    code: ApiErrorCode,
    message: z.string().min(1),
    requestId: z.string().min(1),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
