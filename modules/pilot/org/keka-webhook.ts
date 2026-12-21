// The Keka webhook's request handling (POST /api/v1/webhooks/keka), kept out of apps/pms-web so it is tested with the
// pilot. Keka does not sign webhooks: the only authentication is a custom header the admin adds in Keka's Event Trigger
// (Settings > Communications > Event Triggers > Add Action > Webhook), here `X-PMS-Webhook-Key`, whose value is
// KEKA_WEBHOOK_KEY. Order: the body is read with a hard cap (nothing larger is buffered), then the key is checked, then the
// body is parsed and validated, then the company is checked; only then does anything touch Keka or the database.
// Every refusal is a plain AppError (generic message to the caller, reason in the log), never an error's own text.
import { PILOT_KEKA_WEBHOOK_MAX_BYTES, PilotKekaWebhookBody } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
import { wsWrite, type WsContext } from '@pms/workspace';
import { failureSummary, ingestKekaEvent } from './keka.ts';
import { eventStmt } from './keka-apply.ts';
import { createKekaClient, kekaConfig, KekaError, kekaOffForPersona } from './keka-client.ts';

export const KEKA_WEBHOOK_KEY_HEADER = 'x-pms-webhook-key';
/** The key must be a long random value; a shorter one leaves the route unmounted. */
export const KEKA_WEBHOOK_KEY_MIN = 32;

/**
 * Whether the route is served: the key is set, not blank and not a placeholder, and long enough, and Keka is not held off
 * by persona sign-in (the demo's shared access code; only a kekademo.com sandbox may run beside it).
 */
export function kekaWebhookEnabled(env: Readonly<Record<string, unknown>>): boolean {
  const key = env.KEKA_WEBHOOK_KEY;
  if (kekaOffForPersona(env)) return false;
  // Trimmed, as the platform trims a header's value: a secret saved with a trailing newline must still match.
  return typeof key === 'string' && !key.trim().startsWith('<') && key.trim().length >= KEKA_WEBHOOK_KEY_MIN;
}

const enc = new TextEncoder();

async function digest(value: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', enc.encode(value));
}

/** Compares two secrets by their SHA-256 digests, which are equal in length whatever the secrets are. */
export async function sameSecret(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

/** The request body, never more than `max` bytes buffered: a longer one is refused, by its header or as it arrives. */
export async function readCapped(request: Request, max: number): Promise<Uint8Array> {
  const declared = request.headers.get('content-length');
  if (declared !== null && !(Number(declared) <= max)) throw new AppError('PAYLOAD_TOO_LARGE', { reason: 'keka_body_limit' });
  if (request.body === null) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new AppError('PAYLOAD_TOO_LARGE', { reason: 'keka_body_limit' });
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** JSON or form-encoded (Keka's docs say form, its examples show JSON). The content type decides; a missing one tries both. */
function parseBody(type: string, text: string): unknown {
  const asJson = (): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      throw new AppError('VALIDATION_FAILED', { details: { fields: [] }, reason: 'keka_body_not_json' });
    }
  };
  const asForm = (): unknown => Object.fromEntries(new URLSearchParams(text));
  const t = type.toLowerCase();
  if (t.startsWith('application/json')) return asJson();
  if (t.startsWith('application/x-www-form-urlencoded')) return asForm();
  const trimmed = text.trimStart();
  return trimmed.startsWith('{') ? asJson() : asForm();
}

/** `subDomain` is the company's Keka host (`acme.keka.com`) or its first label (`acme`); either is compared lower-case. */
function companyMatches(subDomain: string, host: string): boolean {
  const s = subDomain.trim().toLowerCase();
  return s === host || s === host.split('.')[0];
}

export interface KekaWebhookDeps {
  readonly env: Readonly<Record<string, unknown>>;
  /** The system's context for this request (an admin with no person ref and no session): built only once the key is right. */
  readonly context: () => Promise<WsContext>;
  readonly fetch?: typeof fetch;
  readonly nowMs?: () => number;
}

export interface KekaWebhookAnswer {
  readonly httpStatus: 200 | 500;
  readonly body: { readonly ok: boolean; readonly status: string };
}

export async function handleKekaWebhook(request: Request, deps: KekaWebhookDeps): Promise<KekaWebhookAnswer> {
  const expected = deps.env.KEKA_WEBHOOK_KEY;
  if (!kekaWebhookEnabled(deps.env) || typeof expected !== 'string') throw new AppError('NOT_FOUND', { reason: 'keka_webhook_off' });

  const bytes = await readCapped(request, PILOT_KEKA_WEBHOOK_MAX_BYTES);
  const given = request.headers.get(KEKA_WEBHOOK_KEY_HEADER);
  if (given === null || !(await sameSecret(given.trim(), expected.trim()))) throw new AppError('UNAUTHENTICATED', { reason: 'keka_bad_key' });

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    throw new AppError('VALIDATION_FAILED', { details: { fields: [] }, reason: 'keka_body_not_utf8' });
  }
  const parsed = PilotKekaWebhookBody.safeParse(parseBody(request.headers.get('content-type') ?? '', text));
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => i.path.map(String).join('.')))].slice(0, 10);
    throw new AppError('VALIDATION_FAILED', { details: { fields }, reason: 'keka_body_invalid' });
  }
  const body = parsed.data;

  const config = kekaConfig(deps.env);
  if (config === null) {
    // The key is right but the API credentials or the company address are missing or not Keka's: record it, so the log
    // says why (the answer stays a bare 500, which Keka retries once the site is set up).
    const ctx = await deps.context();
    const { summary, code } = failureSummary(new KekaError('not_configured'));
    log.warn('keka.ingest_failed', { code });
    await wsWrite(ctx, [eventStmt(ctx, { eventType: body.eventType, hrSystemId: body.employeeIdentifier }, 'failed', summary, { code })]);
    return { httpStatus: 500, body: { ok: false, status: 'failed' } };
  }
  if (!companyMatches(body.subDomain, config.companyHost)) throw new AppError('FORBIDDEN', { reason: 'keka_wrong_company' });

  const client = createKekaClient(config, {
    ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }),
    ...(deps.nowMs === undefined ? {} : { nowMs: deps.nowMs }),
  });
  const result = await ingestKekaEvent(await deps.context(), client, { employeeId: body.employeeIdentifier, eventType: body.eventType });
  if (result.status === 'failed') return { httpStatus: 500, body: { ok: false, status: 'failed' } };
  return { httpStatus: 200, body: { ok: true, status: result.ignored ? 'ignored' : result.status } };
}
