// HTTP conventions every endpoint shares (08 §7.1), and the shape of one catalogue entry (08 §7.3).
import { z } from 'zod';

/** Every externally visible id is an opaque UUID (AZ-38). */
export const Id = z.uuid();
/** A business date, `YYYY-MM-DD` in IST (08 §7.1). */
export const BusinessDate = z.iso.date();
/** An instant: ISO 8601 UTC with milliseconds (08 §7.1). */
export const Instant = z.iso.datetime({ precision: 3 });
/** One per user action, reused on retry (08 §7.1). */
export const IdempotencyKey = z.uuidv4();

/** Every non-GET request sends this header with this value (CSRF, 08 §7.1). */
export const CSRF_HEADER = 'X-PMS-Request';
export const CSRF_HEADER_VALUE = '1';
/** Audited writes send `Idempotency-Key`; a replay answers 200 with `Idempotency-Replayed: true` (08 §7.1). */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const IDEMPOTENCY_REPLAYED_HEADER = 'Idempotency-Replayed';
/** On every response, and in the log line and the audit event (08 §7.1). */
export const REQUEST_ID_HEADER = 'X-Request-Id';

/** 08 §7.3's catalogue id, `API-001` to `API-130`, and §A0's `API-131` to `API-166`. */
export type ApiId = `API-${string}`;
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * One catalogue entry. `path` uses `:name` segments, which `params` describes. `response` is the JSON body of a
 * success, or `no_content` (204) or `redirect` (302). The common errors of 08 §7.3 apply to every entry.
 * `stagingOnly` marks a route that exists only on staging with its secret set (08 §A4.1a, guards 1 and 2); such
 * routes are kept out of `API_ENDPOINTS`.
 */
export interface Endpoint {
  readonly id: ApiId;
  readonly method: HttpMethod;
  readonly path: string;
  readonly params?: z.ZodType;
  readonly query?: z.ZodType;
  readonly body?: z.ZodType;
  readonly response: z.ZodType | 'no_content' | 'redirect';
  readonly stagingOnly?: true;
}
