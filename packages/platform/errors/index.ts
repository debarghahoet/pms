// The error codes and the one error type (08 §2.4). Codes and HTTP statuses are 08 §7.2; classes,
// log levels and job retries are 08 §15.3; the body shape is LL-18. A replayed write is not an error:
// runBatch returns `{ replayed: true }` and the route answers 200 (§5.0), so IDEMPOTENT_REPLAY has no code here.

export type ErrorClass = 'client' | 'access' | 'conflict' | 'capacity' | 'upstream' | 'bug';

interface CodeSpec {
  readonly status: number;
  readonly class: ErrorClass;
  /** Plain English for the SPA to show or replace (§7.2). Never carries submitted data. */
  readonly message: string;
}

export const ERROR_CODES = {
  VALIDATION_FAILED: { status: 400, class: 'client', message: 'Some of the information sent is missing or not valid.' },
  UNAUTHENTICATED: { status: 401, class: 'access', message: 'Sign in to continue.' },
  SESSION_ENDED: { status: 401, class: 'access', message: 'Your session has ended. Sign in again to continue.' },
  STEP_UP_REQUIRED: { status: 401, class: 'access', message: 'Sign in again to confirm it is you.' },
  FORBIDDEN: { status: 403, class: 'access', message: 'You do not have access to do this.' },
  NOT_FOUND: { status: 404, class: 'access', message: 'This could not be found.' },
  CONFLICT_STALE: { status: 409, class: 'conflict', message: 'Someone else changed this first. Reload to see the latest version.' },
  CONFLICT_STATE: { status: 409, class: 'conflict', message: 'This cannot be done in its current state.' },
  CONFLICT_DUPLICATE: { status: 409, class: 'conflict', message: 'This already exists.' },
  WINDOW_CLOSED: { status: 409, class: 'conflict', message: 'The window for this has closed.' },
  PAYLOAD_TOO_LARGE: { status: 413, class: 'client', message: 'The request is too large.' },
  GUARDRAIL_WARN: { status: 422, class: 'client', message: 'Review the guideline warning before you continue.' },
  GUARDRAIL_BLOCK: { status: 422, class: 'client', message: 'Add evidence or a justification to continue.' },
  REASON_REQUIRED: { status: 422, class: 'client', message: 'A reason is required for this change.' },
  RATE_LIMITED: { status: 429, class: 'capacity', message: 'Too many requests. Wait a moment and try again.' },
  INTERNAL: { status: 500, class: 'bug', message: 'Something went wrong on our side.' },
  UPSTREAM_UNAVAILABLE: { status: 502, class: 'upstream', message: 'A service this depends on did not respond. Try again shortly.' },
  QUOTA_EXHAUSTED: { status: 503, class: 'capacity', message: 'The system has reached its daily limit. It will be available again after the reset.' },
  QUOTA_BULK_REFUSED: { status: 503, class: 'capacity', message: 'Bulk work is paused near the daily limit. Try again after the reset.' },
  MAINTENANCE: { status: 503, class: 'capacity', message: 'The system is in maintenance. Try again later.' },
  READ_ONLY_MODE: { status: 503, class: 'capacity', message: 'The system is read-only at the moment.' },
} as const satisfies Record<string, CodeSpec>;

export type ErrorCode = keyof typeof ERROR_CODES;

/** §15.3: how each class is logged and whether jobs retry it. */
export const CLASS_POLICY = {
  client: { log: 'info', jobRetry: 'no' },
  access: { log: 'info', jobRetry: 'no' },
  conflict: { log: 'info', jobRetry: 'no' },
  capacity: { log: 'warn', jobRetry: 'after_reset' },
  upstream: { log: 'warn', jobRetry: 'backoff' },
  bug: { log: 'error', jobRetry: 'once' },
} as const satisfies Record<ErrorClass, { log: 'info' | 'warn' | 'error'; jobRetry: string }>;

export type ErrorDetails = Readonly<Record<string, unknown>>;

export interface AppErrorOptions {
  /** Sent to the client: zod field paths, guardrail counts, the current resource for 409 (§7.2). */
  readonly details?: ErrorDetails;
  /** An identifier for the log only, never sent (LL-25), e.g. `query_budget_exceeded`. */
  readonly reason?: string;
  readonly cause?: unknown;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: ErrorDetails | undefined;
  readonly reason: string | undefined;

  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    // The message is the code, so a stack trace never carries data.
    super(code, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.status = ERROR_CODES[code].status;
    this.details = options.details;
    this.reason = options.reason;
  }

  get errorClass(): ErrorClass {
    return ERROR_CODES[this.code].class;
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

/** Anything that is not an AppError is a bug (§15.3). The original stays as `cause` for the log. */
export function toAppError(e: unknown): AppError {
  return isAppError(e) ? e : new AppError('INTERNAL', { reason: 'unhandled', cause: e });
}

export interface ErrorBody {
  readonly error: {
    readonly code: ErrorCode;
    readonly message: string;
    readonly requestId: string;
    readonly details?: ErrorDetails;
  };
}

/** LL-18: one shape for every error body. INTERNAL never returns detail (§7.2). */
export function toErrorBody(err: AppError, requestId: string): ErrorBody {
  const base = { code: err.code, message: ERROR_CODES[err.code].message, requestId };
  if (err.details === undefined || err.code === 'INTERNAL') return { error: base };
  return { error: { ...base, details: err.details } };
}
