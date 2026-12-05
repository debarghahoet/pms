// HTTP conventions every endpoint shares (08 §7.1), and the shape of one catalogue entry (08 §7.3).
import { z } from 'zod';
import { Key } from '../config/common.ts';

/** Every externally visible id is an opaque UUID (AZ-38). */
export const Id = z.uuid();
/** A business date, `YYYY-MM-DD` in IST (08 §7.1). */
export const BusinessDate = z.iso.date();
/** An instant: ISO 8601 UTC with milliseconds (08 §7.1). */
export const Instant = z.iso.datetime({ precision: 3 });
/** One per user action, reused on retry (08 §7.1). */
export const IdempotencyKey = z.uuidv4();
/** A reason code: a key, never free text (08 §3's `reason_code` columns). 08 fixes no list, so the guards check it. */
export const ReasonCode = Key;
/** A count in a view. */
export const Count = z.int().min(0);
/** The body of a write that takes nothing: 08's `{}`. */
export const EmptyBody = z.strictObject({});

/** `?limit=`: 1 to 100, 50 when absent (08 §7.1). Query values arrive as strings. */
export const Limit = z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.int().max(100)).default(50);
/** `?cursor=`: opaque, the base64url of the last sort key (08 §7.1). */
export const Cursor = z.string().regex(/^[A-Za-z0-9_-]{1,512}$/);
/** The paging half of every list's query (08 §7.1); each list extends it with its own filters. */
export const ListQuery = z.strictObject({ limit: Limit, cursor: Cursor.optional() });
/** A list's response, `{ items, nextCursor }`, with `nextCursor` null on the last page (08 §7.1). */
export function page<T extends z.ZodType>(item: T) {
  return z.strictObject({ items: z.array(item).max(100), nextCursor: Cursor.nullable() });
}

/** Every non-GET request sends this header with this value (CSRF, 08 §7.1). */
export const CSRF_HEADER = 'X-PMS-Request';
export const CSRF_HEADER_VALUE = '1';
/** Audited writes send `Idempotency-Key`; a replay answers 200 with `Idempotency-Replayed: true` (08 §7.1). */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const IDEMPOTENCY_REPLAYED_HEADER = 'Idempotency-Replayed';
/** On every response, and in the log line and the audit event (08 §7.1). */
export const REQUEST_ID_HEADER = 'X-Request-Id';
/** A versioned resource answers with its version in `ETag`; a write marked `ifMatch` sends it back (08 §7.1). */
export const ETAG_HEADER = 'ETag';
export const IF_MATCH_HEADER = 'If-Match';
/**
 * Both headers' value: the version as a quoted entity tag, `"<version>"` (08 §7.1). `EntityTag.parse('"3"')` is 3 and
 * `EntityTag.encode(3)` is `"3"`, so the client and the Worker write it alike.
 */
export const EntityTag = z.codec(z.string().regex(/^"[1-9]\d{0,9}"$/), z.int().min(1), {
  decode: (tag) => Number(tag.slice(1, -1)),
  encode: (version) => `"${version}"`,
});

/** 08 §7.3's catalogue id, `API-001` to `API-130`, and §A0's `API-131` to `API-166`. */
export type ApiId = `API-${string}`;
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * One catalogue entry. `path` uses `:name` segments, which `params` describes. `response` is the JSON body of a
 * success, or `no_content` (204) or `redirect` (302). The common errors of 08 §7.3 apply to every entry.
 * `stagingOnly` marks a route that exists only on staging with its secret set (08 §A4.1a, guards 1 and 2); such
 * routes are kept out of `API_ENDPOINTS`.
 *
 * `ifMatch` marks the writes whose 08 §7.3 row asks for `If-Match` (08 §7.1). `required`: every call sends the
 * version the client read. `after_creation`: a PUT that creates its resource sends none the first time, then the
 * version from its answer (API-165, API-166). A version that differs is `409 CONFLICT_STALE` (§7.2).
 */
export interface Endpoint {
  readonly id: ApiId;
  readonly method: HttpMethod;
  readonly path: string;
  readonly params?: z.ZodType;
  readonly query?: z.ZodType;
  readonly body?: z.ZodType;
  readonly response: z.ZodType | 'no_content' | 'redirect';
  readonly ifMatch?: 'required' | 'after_creation';
  readonly stagingOnly?: true;
}
