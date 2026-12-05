// The typed API client (08 §2.6, §7.1, §7.2, §A4.9). It calls 08 §7.3's endpoints from @pms/contracts on this
// origin only, never retries, and reports each outcome to the system store, which the shell reads for the session
// flow (D84), the bottom notice bar (D97) and the full-page maintenance notice. Every other error goes back to the
// caller, which owns its message (09 §9.5).
import {
  type AccessMode,
  ApiErrorCode,
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  ETAG_HEADER,
  EntityTag,
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENCY_REPLAYED_HEADER,
  IF_MATCH_HEADER,
  REQUEST_ID_HEADER,
  type Endpoint,
} from '@pms/contracts/api';
import { z } from 'zod';

// ---------------------------------------------------------------------------------------------------------------
// Requests

/** An endpoint the client can call: JSON or 204 on success. Sign-in and step-up are browser navigations instead. */
export type CallableEndpoint = Endpoint & { readonly response: z.ZodType | 'no_content' };

/** The writes with no audit row, which send no `Idempotency-Key` (08 §7.1): prefs and the two draft saves. */
export const UNAUDITED_WRITES = ['API-011', 'API-015', 'API-090'] as const;

type Schema<E, K extends 'params' | 'query' | 'body'> = E extends { readonly [P in K]: infer S extends z.ZodType } ? S : never;
type Field<N extends string, S extends z.ZodType> = Record<never, never> extends z.input<S> ? { [P in N]?: z.input<S> } : { [P in N]: z.input<S> };
type Option<E, K extends 'params' | 'query' | 'body'> = [Schema<E, K>] extends [never] ? { [P in K]?: never } : Field<K, Schema<E, K>>;
/**
 * `If-Match`, from the endpoint's marker (08 §7.1): the version the change was based on, from the last answer
 * (`RecordView.version`, then each `DraftSaved.version`). A stale one is `409 CONFLICT_STALE`, the caller's to show.
 */
type IfMatchOption<E extends CallableEndpoint> = E extends { readonly ifMatch: 'required' }
  ? { ifMatch: number }
  : E extends { readonly ifMatch: 'after_creation' }
    ? { /** None on the PUT that creates the resource; its version on every later one. */ ifMatch?: number }
    : { ifMatch?: never };
type WriteOptions<E extends CallableEndpoint> = E['method'] extends 'GET'
  ? { idempotencyKey?: never; ifMatch?: never }
  : (E['id'] extends (typeof UNAUDITED_WRITES)[number]
      ? { idempotencyKey?: never }
      : { /** The person's action's key, the same on every retry of it (08 §7.1). */ idempotencyKey: string }) &
      IfMatchOption<E>;

/** What a call takes: the endpoint's params, query and body, typed from its schemas, and the write headers. */
export type CallOptions<E extends CallableEndpoint> = Option<E, 'params'> &
  Option<E, 'query'> &
  Option<E, 'body'> &
  WriteOptions<E> & { signal?: AbortSignal };

export type ResponseData<E extends CallableEndpoint> = E['response'] extends z.ZodType ? z.output<E['response']> : undefined;

export interface ApiResponse<T> {
  data: T;
  /** The `ETag` header's version (`EntityTag`); null when the answer has none. */
  version: number | null;
  /** True when the server answered a repeat of a write it had already done (`Idempotency-Replayed`): a success. */
  replayed: boolean;
  /** `X-Request-Id`, for support. */
  requestId: string | null;
}

/** A new key for one action of the person's; keep it for every retry of that action (08 §7.1). UUIDv4. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

// ---------------------------------------------------------------------------------------------------------------
// Failures

/** Failures every page reacts to, whatever the request was (08 §2.6). */
export type SystemFailure =
  | 'unauthenticated' // UNAUTHENTICATED: no session, so sign in (SCR-01)
  | 'session-ended' // SESSION_ENDED: sign in again in a second tab, keeping the page (D84)
  | 'step-up' // STEP_UP_REQUIRED: the second-tab step-up
  | 'paused' // QUOTA_EXHAUSTED, or a 429 or 503 that isn't the API's JSON (UX-33)
  | 'read-only' // READ_ONLY_MODE
  | 'maintenance' // MAINTENANCE: the full-page notice (09 §3.8)
  | 'unreachable'; // no answer, or an answer that isn't the API's (09 §3.10)

const SYSTEM_FAILURES: Partial<Record<ApiErrorCode, SystemFailure>> = {
  UNAUTHENTICATED: 'unauthenticated',
  SESSION_ENDED: 'session-ended',
  STEP_UP_REQUIRED: 'step-up',
  QUOTA_EXHAUSTED: 'paused',
  READ_ONLY_MODE: 'read-only',
  MAINTENANCE: 'maintenance',
};

/** What a failed call ended as: a system failure; `rejected`, an error the caller shows; or `contract`, a bug. */
export type ApiErrorKind = SystemFailure | 'rejected' | 'contract';

/** The client's own codes: no answer, an answer that isn't the API's, and a 2xx body its schema refuses. */
export type ClientErrorCode = 'NETWORK' | 'NO_ENVELOPE' | 'CONTRACT';

export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly kind: ApiErrorKind,
    readonly code: ApiErrorCode | ClientErrorCode | (string & {}),
    readonly status: number | null,
    readonly requestId: string | null,
    /** 08 §7.2's `details`: field errors, a guard's name, guardrail counts, or the current resource on a 409. */
    readonly details: unknown,
    /** 08 §7.2's plain-English `message`, for the screen to show or replace. */
    readonly apiMessage: string | null,
  ) {
    super(`API ${status ?? 'no answer'}: ${code}`);
  }
}

/**
 * The error body, read leniently: the code stays open, so a code this build doesn't know yet is the caller's to
 * show, and `message` and `requestId` may be missing, as in today's fallback 404s. `ApiErrorBody` is the strict form.
 */
const ErrorReply = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().optional(),
    requestId: z.string().optional(),
    details: z.unknown().optional(),
  }),
});

// ---------------------------------------------------------------------------------------------------------------
// The client

/** One outcome per call, for the system store. */
export interface ApiOutcome {
  /** True when the Worker answered with the API's JSON, so it is reachable and its quota isn't exhausted. */
  answered: boolean;
  /** A 2xx answer. */
  ok: boolean;
  /** Anything but GET. */
  write: boolean;
  failure: SystemFailure | null;
}

export interface ApiClient {
  request<E extends CallableEndpoint>(
    endpoint: E,
    ...options: Record<never, never> extends CallOptions<E> ? [options?: CallOptions<E>] : [options: CallOptions<E>]
  ): Promise<ApiResponse<ResponseData<E>>>;
}

export interface ApiClientOptions {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  report?: (outcome: ApiOutcome) => void;
}

/** This origin's API, auth routes and health check (08 §7.1). Never a full URL. */
const SAME_ORIGIN_PATH = /^\/(?:api\/v1\/|auth\/|healthz$)/;

interface LooseOptions {
  params?: unknown;
  query?: unknown;
  body?: unknown;
  idempotencyKey?: string;
  ifMatch?: number;
  signal?: AbortSignal;
}

export function createApiClient({
  fetch: send = (url, init) => fetch(url, init),
  report = () => {},
}: ApiClientOptions = {}): ApiClient {
  async function request(endpoint: CallableEndpoint, options: LooseOptions = {}): Promise<ApiResponse<unknown>> {
    const url = urlFor(endpoint, options);
    const write = endpoint.method !== 'GET';
    const outcome = (answered: boolean, ok: boolean, failure: SystemFailure | null) =>
      report({ answered, ok, write, failure });

    let response: Response;
    try {
      response = await send(url, init(endpoint, options));
    } catch (cause) {
      if (options.signal?.aborted) throw cause; // the caller cancelled it: nothing failed
      outcome(false, false, 'unreachable');
      throw new ApiError('unreachable', 'NETWORK', null, null, null, null);
    }

    const requestId = response.headers.get(REQUEST_ID_HEADER);
    const json = await readJson(response);
    options.signal?.throwIfAborted();

    if (response.ok) {
      outcome(true, true, null);
      const result = (data: unknown): ApiResponse<unknown> => ({
        data,
        version: versionOf(response.headers.get(ETAG_HEADER)),
        replayed: response.headers.get(IDEMPOTENCY_REPLAYED_HEADER) === 'true',
        requestId,
      });
      if (endpoint.response === 'no_content') return result(undefined);
      const parsed = json ? endpoint.response.safeParse(json.value) : null;
      if (!parsed?.success) {
        throw new ApiError('contract', 'CONTRACT', response.status, requestId, parsed?.error.issues ?? null, null);
      }
      return result(parsed.data);
    }

    const reply = json ? ErrorReply.safeParse(json.value) : null;
    if (!reply?.success) {
      // Not the API's JSON: Cloudflare's own page when the Worker's request limit is hit (09 §3.10), or no Worker.
      const failure = response.status === 429 || response.status === 503 ? 'paused' : 'unreachable';
      outcome(false, false, failure);
      throw new ApiError(failure, 'NO_ENVELOPE', response.status, requestId, null, null);
    }
    const { code, message, details, requestId: bodyRequestId } = reply.data.error;
    const known = ApiErrorCode.safeParse(code);
    const failure = (known.success && SYSTEM_FAILURES[known.data]) || null;
    outcome(true, false, failure);
    throw new ApiError(failure ?? 'rejected', code, response.status, requestId ?? bodyRequestId ?? null, details ?? null, message ?? null);
  }
  return { request: request as ApiClient['request'] };
}

function urlFor(endpoint: CallableEndpoint, options: LooseOptions): string {
  const params = (endpoint.params?.parse(options.params) ?? {}) as Record<string, unknown>;
  const path = endpoint.path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(String(params[name])));
  if (!SAME_ORIGIN_PATH.test(path)) throw new TypeError(`Not a path on this origin's API: ${path}`);
  if (!endpoint.query || options.query === undefined) return path;
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(endpoint.query.parse(options.query) as Record<string, unknown>)) {
    if (value !== undefined) search.set(name, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

function init(endpoint: CallableEndpoint, options: LooseOptions): RequestInit {
  const headers = new Headers({ Accept: 'application/json', [CSRF_HEADER]: CSRF_HEADER_VALUE });
  let body: string | null = null;
  if (endpoint.body) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(endpoint.body.parse(options.body));
  }
  if (options.idempotencyKey !== undefined) headers.set(IDEMPOTENCY_KEY_HEADER, options.idempotencyKey);
  if (options.ifMatch !== undefined) headers.set(IF_MATCH_HEADER, EntityTag.encode(options.ifMatch));
  return {
    method: endpoint.method,
    headers,
    body,
    credentials: 'same-origin', // the session cookie goes to this origin only
    mode: 'same-origin', // and a redirect to another origin fails
    signal: options.signal ?? null,
  };
}

async function readJson(response: Response): Promise<{ value: unknown } | null> {
  if (!/^application\/json\b/i.test(response.headers.get('Content-Type') ?? '')) return null;
  try {
    return { value: await response.json() };
  } catch {
    return null;
  }
}

/** The version in an `ETag` header, read with the contract's codec; anything else is no version. */
function versionOf(etag: string | null): number | null {
  const parsed = etag === null ? null : EntityTag.safeParse(etag);
  return parsed?.success ? parsed.data : null;
}

// ---------------------------------------------------------------------------------------------------------------
// The system store: what every page shows about the system. No timers, navigation or cross-tab signals here; the
// flows that read it own those.

export interface SystemState {
  /** What the session flow must do next; null while the session works. Only that flow clears it. */
  session: 'sign-in' | 'sign-in-again' | 'step-up' | null;
  /** The notice bar's condition: one at a time, by priority paused, then read-only, then network (11 §11.7). */
  notice: 'paused' | 'read-only' | 'network' | null;
  /** MAINTENANCE: the page is replaced by the full-page notice (09 §3.8). */
  maintenance: boolean;
}

export const INITIAL_SYSTEM_STATE: SystemState = { session: null, notice: null, maintenance: false };

export function reduceSystem(state: SystemState, outcome: ApiOutcome): SystemState {
  let { session, notice, maintenance } = state;
  if (outcome.answered) {
    // The API answered: it is reachable, its quota isn't exhausted and it isn't in maintenance.
    if (notice === 'paused' || notice === 'network') notice = null;
    // Read-only mode is over only when a write gets through.
    if (notice === 'read-only' && outcome.ok && outcome.write) notice = null;
    maintenance = false;
  }
  switch (outcome.failure) {
    case 'unauthenticated':
      session = 'sign-in';
      break;
    case 'session-ended':
      session = 'sign-in-again';
      break;
    case 'step-up':
      session = 'step-up';
      break;
    case 'maintenance':
      maintenance = true;
      break;
    case 'paused':
      notice = 'paused';
      break;
    case 'read-only':
      if (notice !== 'paused') notice = 'read-only';
      break;
    case 'unreachable':
      notice ??= 'network';
      break;
    case null:
      break;
  }
  const same = session === state.session && notice === state.notice && maintenance === state.maintenance;
  return same ? state : { session, notice, maintenance };
}

/**
 * The global mode the session bootstrap reports (API-005's `mode`, AZ-21), so a mode in force at load shows at once
 * (11 §11.7: read-only is "usually known from the session"), not only after a write fails.
 */
export function reduceMode(state: SystemState, mode: AccessMode): SystemState {
  let { notice, maintenance } = state;
  if (mode === 'read_only' && notice !== 'paused') notice = 'read-only';
  if (mode === 'normal' && notice === 'read-only') notice = null;
  if (mode === 'locked') maintenance = true;
  return notice === state.notice && maintenance === state.maintenance ? state : { ...state, notice, maintenance };
}

export interface SystemStore {
  getSnapshot(): SystemState;
  subscribe(listener: () => void): () => void;
  report(outcome: ApiOutcome): void;
  /** The session bootstrap's `mode`, each time the bootstrap is fetched. */
  setMode(mode: AccessMode): void;
  /** The session flow has acted on `session` (a redirect to sign in, or a sign-in in another tab). */
  clearSession(): void;
}

/** A store for `useSyncExternalStore`: the snapshot changes identity only when the state changes. */
export function createSystemStore(initial: SystemState = INITIAL_SYSTEM_STATE): SystemStore {
  let state = initial;
  const listeners = new Set<() => void>();
  const apply = (next: SystemState): void => {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
  };
  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    report: (outcome) => apply(reduceSystem(state, outcome)),
    setMode: (mode) => apply(reduceMode(state, mode)),
    clearSession: () => apply(state.session === null ? state : { ...state, session: null }),
  };
}

/** The app's one store and client. */
export const system = createSystemStore();
export const api = createApiClient({ report: system.report });
