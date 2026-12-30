// Keka's API from this Worker (D10 pilot exception), as Keka documents it (developers.keka.com):
// - A token: POST https://login.keka.com/connect/token (the sandbox's is login.kekademo.com), form-encoded with
//   grant_type=kekaapi, scope=kekaapi, client_id, client_secret and api_key. It lasts `expires_in` seconds (86400 in
//   Keka's example), and there is no refresh token: ask again.
// - Then `Authorization: Bearer <token>` on https://<company>.keka.com/api/v1/... Keka allows 50 requests a minute and
//   answers 429 above that.
// The token is kept in this isolate's memory until shortly before it ends. A 401 fetches a new one once. Errors carry a
// code and never Keka's body, the token or any credential, so nothing here can leak one into a log or an answer.
export interface KekaConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly apiKey: string;
  /** `https://company.keka.com`, no path. */
  readonly companyOrigin: string;
  readonly companyHost: string;
  readonly tokenUrl: string;
}

export type KekaErrorCode =
  | 'not_configured'
  | 'token_refused'
  | 'unauthorized'
  /** 403: the token is good but the API key lacks the scope (`Employee And Org Information`). Never worth retrying. */
  | 'forbidden'
  /** A 3xx: the bearer token is never sent on to wherever Keka pointed. */
  | 'redirected'
  | 'rate_limited'
  | 'not_found'
  | 'upstream_error'
  | 'bad_response'
  | 'network';

/** Carries a code and the HTTP status only: never a body, a header or a credential. */
export class KekaError extends Error {
  readonly code: KekaErrorCode;
  readonly status: number | undefined;
  constructor(code: KekaErrorCode, status?: number) {
    super(code);
    this.name = 'KekaError';
    this.code = code;
    this.status = status;
  }
  /** Worth Keka (or the admin) trying again later. */
  get retryable(): boolean {
    return this.code === 'rate_limited' || this.code === 'upstream_error' || this.code === 'network';
  }
}

/** The only hosts Keka's API lives on (the sandbox included): the bearer token is sent to no other. */
const KEKA_HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?\.(keka|kekademo)\.com$/;

/** How long one request to Keka may take before it counts as a network failure. */
const REQUEST_TIMEOUT_MS = 15_000;

const present = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && !v.startsWith('<');

/**
 * Whether this build signs people in with a persona access code (the demo): the same two conditions as `personaEnabled` in
 * apps/pms-web/src/routes.ts (`ENVIRONMENT` is "staging" and `PERSONA_ACCESS_CODE` holds something).
 */
export function personaSignInOn(env: Readonly<Record<string, unknown>>): boolean {
  const code = env.PERSONA_ACCESS_CODE;
  return env.ENVIRONMENT === 'staging' && typeof code === 'string' && code.trim().length > 0;
}

/** True when KEKA_COMPANY_URL is a `*.kekademo.com` sandbox address. */
function sandboxCompany(company: unknown): boolean {
  if (typeof company !== 'string') return false;
  try {
    const url = new URL(company.trim());
    return url.protocol === 'https:' && url.hostname.endsWith('.kekademo.com');
  } catch {
    return false;
  }
}

/**
 * Keka is OFF in a build with persona sign-in (the shared access-code demo): anyone holding the code would otherwise
 * read, or cause the creation of, real employees there. Only a `*.kekademo.com` sandbox is allowed beside it. Both the
 * webhook mount and the API calls honour this.
 */
export function kekaOffForPersona(env: Readonly<Record<string, unknown>>): boolean {
  return personaSignInOn(env) && !sandboxCompany(env.KEKA_COMPANY_URL);
}

/**
 * The one opening beside persona sign-in, for staging with real people: an admin's departments, preview and import
 * (API-412, 403, 413) when `KEKA_ON_WITH_PERSONA` is `import-only` (trimmed, as a secret saved with a newline is still that). The webhook and replay stay off, and nothing
 * but a staging build honours it. While it is set, whoever holds the access code can sign in as the admin persona and
 * read or import real employees, so it is set for the import and removed after (docs/dev/pilot.md).
 */
function importBesidePersona(env: Readonly<Record<string, unknown>>): boolean {
  const open = env.KEKA_ON_WITH_PERSONA;
  return env.ENVIRONMENT === 'staging' && typeof open === 'string' && open.trim() === 'import-only';
}

/**
 * The credentials from the Worker's secrets, or null while any is missing or the company address is not an https
 * address on `<company>.keka.com` or `<company>.kekademo.com` (a typo such as `.keka.co` would otherwise receive the
 * bearer token), or while persona sign-in is on (`kekaOffForPersona`; `use` 'admin_import' may pass it, see above). The address is cut to its origin: whatever path was pasted is dropped.
 */
export function kekaConfig(env: Readonly<Record<string, unknown>>, use: 'any' | 'admin_import' = 'any'): KekaConfig | null {
  const { KEKA_CLIENT_ID: id, KEKA_CLIENT_SECRET: secret, KEKA_API_KEY: key, KEKA_COMPANY_URL: company } = env;
  if (kekaOffForPersona(env) && !(use === 'admin_import' && importBesidePersona(env))) return null;
  if (!present(id) || !present(secret) || !present(key) || !present(company)) return null;
  let url: URL;
  try {
    url = new URL(company.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.port !== '') return null;
  if (!KEKA_HOST.test(url.hostname)) return null;
  const sandbox = url.hostname.endsWith('.kekademo.com');
  return {
    clientId: id.trim(),
    clientSecret: secret.trim(),
    apiKey: key.trim(),
    companyOrigin: url.origin,
    companyHost: url.hostname.toLowerCase(),
    tokenUrl: sandbox ? 'https://login.kekademo.com/connect/token' : 'https://login.keka.com/connect/token',
  };
}

/** Seconds before a token's end at which it is no longer used. */
const TOKEN_MARGIN_S = 120;
/** The longest a 429's Retry-After is waited out inside one request; longer fails as retryable. */
const MAX_RETRY_WAIT_MS = 2000;

interface CachedToken {
  readonly token: string;
  readonly expiresAtMs: number;
}
const tokens = new Map<string, CachedToken>();

/** Test only: forget every kept token. */
export function resetKekaTokenCache(): void {
  tokens.clear();
}

export interface KekaClientOptions {
  /** Defaults to the global `fetch`, read at call time. */
  readonly fetch?: typeof fetch;
  readonly nowMs?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

export interface KekaPage<T> {
  readonly data: T[];
  readonly totalPages: number;
}

export interface KekaClient {
  /** GET `path` (such as `/hris/employees/<id>`) under `{company}/api/v1`; the parsed JSON, or a KekaError. */
  get(path: string): Promise<unknown>;
  /** Every page of a list endpoint, pageSize 200, at most `maxPages` of them. */
  list(path: string, maxPages: number): Promise<{ readonly items: unknown[]; readonly truncated: boolean }>;
}

/** A 3xx: with `redirect: 'manual'` a Worker hands the redirect back as it is. */
const isRedirect = (res: Response): boolean => res.status >= 300 && res.status < 400;

const sleepFor = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function createKekaClient(config: KekaConfig, options: KekaClientOptions = {}): KekaClient {
  // Never follows a redirect (the token would go with it), and gives up after REQUEST_TIMEOUT_MS.
  const doFetch = (input: string, init: RequestInit): Promise<Response> =>
    (options.fetch ?? globalThis.fetch)(input, { ...init, redirect: 'manual', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const now = options.nowMs ?? Date.now;
  const sleep = options.sleep ?? sleepFor;
  const cacheKey = `${config.tokenUrl}|${config.clientId}`;

  async function fetchToken(): Promise<string> {
    let res: Response;
    try {
      res = await doFetch(config.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': 'pms-pilot' },
        body: new URLSearchParams({
          grant_type: 'kekaapi',
          scope: 'kekaapi',
          client_id: config.clientId,
          client_secret: config.clientSecret,
          api_key: config.apiKey,
        }).toString(),
      });
    } catch {
      throw new KekaError('network');
    }
    if (isRedirect(res)) throw new KekaError('redirected', res.status);
    if (res.status === 429) throw new KekaError('rate_limited', 429);
    if (res.status >= 500) throw new KekaError('upstream_error', res.status);
    if (!res.ok) throw new KekaError('token_refused', res.status);
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new KekaError('bad_response', res.status);
    }
    const o = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
    const token = o.access_token;
    if (!present(token)) throw new KekaError('bad_response', res.status);
    const lifeS = typeof o.expires_in === 'number' && Number.isFinite(o.expires_in) && o.expires_in > 0 ? o.expires_in : 3600;
    tokens.set(cacheKey, { token, expiresAtMs: now() + Math.max(0, lifeS - TOKEN_MARGIN_S) * 1000 });
    return token;
  }

  async function bearer(forceNew: boolean): Promise<string> {
    const kept = tokens.get(cacheKey);
    if (!forceNew && kept !== undefined && kept.expiresAtMs > now()) return kept.token;
    return fetchToken();
  }

  async function send(url: string): Promise<Response> {
    let renewed = false;
    let waited = false;
    for (;;) {
      const token = await bearer(renewed);
      let res: Response;
      try {
        res = await doFetch(url, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'pms-pilot' } });
      } catch {
        throw new KekaError('network');
      }
      if (isRedirect(res)) throw new KekaError('redirected', res.status);
      if (res.status === 401) {
        if (renewed) throw new KekaError('unauthorized', 401);
        renewed = true;
        tokens.delete(cacheKey);
        continue;
      }
      if (res.status === 429) {
        const after = Number(res.headers.get('retry-after'));
        const waitMs = Number.isFinite(after) && after > 0 ? after * 1000 : 1000;
        if (waited || waitMs > MAX_RETRY_WAIT_MS) throw new KekaError('rate_limited', 429);
        waited = true;
        await sleep(waitMs);
        continue;
      }
      return res;
    }
  }

  async function get(path: string): Promise<unknown> {
    const res = await send(`${config.companyOrigin}/api/v1${path}`);
    if (res.status === 404) throw new KekaError('not_found', 404);
    if (res.status === 403) throw new KekaError('forbidden', 403);
    if (res.status >= 500) throw new KekaError('upstream_error', res.status);
    if (!res.ok) throw new KekaError('upstream_error', res.status);
    try {
      return await res.json();
    } catch {
      throw new KekaError('bad_response', res.status);
    }
  }

  async function list(path: string, maxPages: number): Promise<{ items: unknown[]; truncated: boolean }> {
    const items: unknown[] = [];
    const join = path.includes('?') ? '&' : '?';
    for (let page = 1; page <= maxPages; page++) {
      const body = await get(`${path}${join}pageNumber=${page}&pageSize=200`);
      const o = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
      const data = Array.isArray(o.data) ? o.data : Array.isArray(body) ? (body as unknown[]) : null;
      if (data === null) throw new KekaError('bad_response');
      items.push(...data);
      const totalPages = typeof o.totalPages === 'number' ? o.totalPages : page;
      if (data.length === 0 || page >= totalPages) return { items, truncated: false };
    }
    return { items, truncated: true };
  }

  return { get, list };
}
