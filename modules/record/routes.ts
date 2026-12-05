// The check-in routes (API-010, API-012, API-014 to API-020; 08 §7.3) as a Hono sub-app at their catalogue paths,
// for pms-web to mount at `/`: `app.route('/', checkinRoutes(deps))`, before its `/api/*` catch-all. The mount
// supplies, per 08 §7.1: the request id, clock and budget; the session (401 without one); CSRF on non-GET; the rate
// limit; and `Cache-Control: no-store`. Here: the params, body, `Idempotency-Key` and `If-Match` checks (§7.1),
// the policy (through the service) and the answer with its `ETag`. Handlers touch no database (handlers-no-db).
import {
  AcknowledgeBody,
  ActionItemDoneBody,
  AmendBody,
  DraftBody,
  ETAG_HEADER,
  EntityTag,
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENCY_REPLAYED_HEADER,
  IdempotencyKey,
  IF_MATCH_HEADER,
  RECORD_ENDPOINTS,
  REQUEST_ID_HEADER,
  SubmitBody,
} from '@pms/contracts/api';
import type { AuditAction } from '@pms/audit';
import { AppError, toAppError, toErrorBody } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { log } from '@pms/platform/log';
import { type Context, type Env, Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  acknowledgeRecord,
  amendRecord,
  type CheckinContext,
  discardDraft,
  markItemDone,
  readRecord,
  readVersion,
  saveDraft,
  startCheckin,
  submitRecord,
} from './service.ts';

export interface CheckinRoutesDeps<E extends Env> {
  /** The request's context from the mount's steps: its D1, budget, now, principal, audit origin and content keys. */
  readonly context: (c: Context<E>) => CheckinContext | Promise<CheckinContext>;
  /** The app's error answer (§7.2); a plain envelope when absent. */
  readonly onError?: (err: Error, c: Context<E>) => Response | Promise<Response>;
  /** API-010's audit action until the allow-list has `action_item.status` (tests only). */
  readonly itemAuditAction?: AuditAction;
}

/** 08 §7.1: a JSON body of at most 64 KB. */
const BODY_LIMIT_BYTES = 64 * 1024;

interface Parser<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: readonly { path: readonly PropertyKey[] }[] } };
}

function invalid(paths: readonly (readonly PropertyKey[])[], reason: string): AppError {
  const fields = [...new Set(paths.map((p) => p.map(String).join('.')))].slice(0, 20);
  return new AppError('VALIDATION_FAILED', { details: { fields }, reason });
}

function parse<T>(schema: Parser<T>, value: unknown, reason: string): T {
  const out = schema.safeParse(value);
  if (!out.success) throw invalid(out.error.issues.map((i) => i.path), reason);
  return out.data;
}

async function body<T>(c: Context, schema: Parser<T>): Promise<T> {
  if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('application/json')) throw invalid([], 'content_type');
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > BODY_LIMIT_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', { reason: 'body_limit' });
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw invalid([], 'json_malformed');
  }
  return parse(schema, value, 'body_invalid');
}

/** Every audited write sends a UUIDv4 `Idempotency-Key` (§7.1). */
function idempotencyKey(c: Context): string {
  const key = IdempotencyKey.safeParse(c.req.header(IDEMPOTENCY_KEY_HEADER));
  if (!key.success) throw new AppError('VALIDATION_FAILED', { details: { header: IDEMPOTENCY_KEY_HEADER }, reason: 'idempotency_key' });
  return key.data;
}

/** A write marked `ifMatch: 'required'` without a well-formed `If-Match` is malformed: 400, naming the header (AG-00). */
function ifMatch(c: Context): number {
  const tag = EntityTag.safeParse(c.req.header(IF_MATCH_HEADER));
  if (!tag.success) throw new AppError('VALIDATION_FAILED', { details: { header: IF_MATCH_HEADER }, reason: 'if_match' });
  return tag.data;
}

function written(c: Context, replayed: boolean, version?: number): void {
  if (replayed) c.header(IDEMPOTENCY_REPLAYED_HEADER, 'true');
  if (version !== undefined) c.header(ETAG_HEADER, EntityTag.encode(version));
}

function plainError(err: Error, c: Context): Response {
  const e = toAppError(err);
  if (e.code === 'INTERNAL') log.failure('checkin.request_failed', err, { reason: e.reason ?? null });
  const requestId = c.res.headers.get(REQUEST_ID_HEADER) ?? c.req.header(REQUEST_ID_HEADER) ?? uuid();
  return c.json(toErrorBody(e, requestId), e.status as ContentfulStatusCode);
}

export function checkinRoutes<E extends Env>(deps: CheckinRoutesDeps<E>): Hono<E> {
  const app = new Hono<E>();
  const E = RECORD_ENDPOINTS;
  const ctx = (c: Context<E>) => deps.context(c);
  const params = <T>(c: Context<E>, schema: Parser<T>) => parse(schema, c.req.param(), 'params_invalid');

  app.patch(E['API-010'].path, async (c) => {
    const { id } = params(c, E['API-010'].params);
    const key = idempotencyKey(c);
    await body(c, ActionItemDoneBody);
    const out = await markItemDone(await ctx(c), id, key, deps.itemAuditAction ? { auditAction: deps.itemAuditAction } : {});
    written(c, out.replayed);
    return c.json(out.value);
  });

  app.post(E['API-012'].path, async (c) => {
    const { id } = params(c, E['API-012'].params);
    const key = idempotencyKey(c);
    await body(c, E['API-012'].body);
    const out = await startCheckin(await ctx(c), id, key);
    written(c, out.replayed, out.value.version);
    return c.json(out.value);
  });

  app.get(E['API-014'].path, async (c) => {
    const { id } = params(c, E['API-014'].params);
    const view = await readRecord(await ctx(c), id);
    written(c, false, view.version);
    return c.json(view);
  });

  app.put(E['API-015'].path, async (c) => {
    const { id } = params(c, E['API-015'].params);
    const version = ifMatch(c);
    const draft = await body(c, DraftBody);
    const saved = await saveDraft(await ctx(c), id, version, draft);
    written(c, false, saved.version);
    return c.json(saved);
  });

  app.delete(E['API-016'].path, async (c) => {
    const { id } = params(c, E['API-016'].params);
    const out = await discardDraft(await ctx(c), id, idempotencyKey(c));
    written(c, out.replayed);
    return c.body(null, 204);
  });

  app.post(E['API-017'].path, async (c) => {
    const { id } = params(c, E['API-017'].params);
    const key = idempotencyKey(c);
    const version = ifMatch(c);
    const submission = await body(c, SubmitBody);
    const out = await submitRecord(await ctx(c), id, version, submission, key);
    written(c, out.replayed, out.value.version);
    return c.json(out.value);
  });

  app.post(E['API-018'].path, async (c) => {
    const { id } = params(c, E['API-018'].params);
    const key = idempotencyKey(c);
    const raw = await body(c, { safeParse: (v: unknown) => ({ success: true as const, data: v }) });
    // 08 §7.3: an amend without its reason is REASON_REQUIRED, before the rest of the body is checked.
    if (typeof raw !== 'object' || raw === null || !('reasonCode' in raw) || raw.reasonCode === null || raw.reasonCode === '') {
      throw new AppError('REASON_REQUIRED', { details: { fields: ['reasonCode'] }, reason: 'amend_reason' });
    }
    const amend = parse(AmendBody, raw, 'body_invalid');
    const out = await amendRecord(await ctx(c), id, amend, key);
    written(c, out.replayed, out.value.version);
    return c.json(out.value);
  });

  app.post(E['API-019'].path, async (c) => {
    const { id } = params(c, E['API-019'].params);
    const key = idempotencyKey(c);
    const ack = await body(c, AcknowledgeBody);
    const out = await acknowledgeRecord(await ctx(c), id, ack, key);
    written(c, out.replayed, out.value.version);
    return c.json(out.value);
  });

  app.get(E['API-020'].path, async (c) => {
    const { id, seq } = params(c, E['API-020'].params);
    return c.json(await readVersion(await ctx(c), id, seq));
  });

  app.onError(deps.onError ?? plainError);
  return app;
}
