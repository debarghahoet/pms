// The Keka employee webhook's processing and the event log read (API-400). D10 pilot exception; D-P5 override-respecting.
// The route (apps/pms-web/src/app.ts) is mounted only for the pilot with KEKA_WEBHOOK_KEY set; the request handling
// (size cap, key, body, company check) is keka-webhook.ts; reading and applying an employee is keka-apply.ts.
//
// What Keka sends is only {employeeIndentifier, eventType, subDomain}. So an event is a nudge: we look the event type up in
// the mapping (keka-employee.ts `KEKA_EVENT_KINDS`; an unknown type is recorded and nothing else), fetch the employee's
// CURRENT state from Keka's API, and apply that. Re-processing an event is harmless, which is also why there is no
// deduplication: a failed event is simply tried again when Keka retries.
//
// The status column's CHECK has applied, skipped_override, needs_review and failed. An event type we don't map is
// recorded as `needs_review` with `details.ignored = true` and an "Ignored:" summary (a new status would need a migration),
// which also shows the owner the real event names to add to the mapping.
import type { PilotKekaEventItem, PilotKekaEventKind, PilotKekaEventStatus } from '@pms/contracts/api';
import { isAppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
import { forbidden, wsAll, wsWrite, type WsContext } from '@pms/workspace';
import { applyKekaEmployee, eventStmt, type EventInfo, record } from './keka-apply.ts';
import { type KekaClient, KekaError } from './keka-client.ts';
import { classifyKekaEvent, parseKekaEmployee } from './keka-employee.ts';

export interface KekaIngestResult {
  readonly status: PilotKekaEventStatus;
  readonly ignored: boolean;
  readonly summary: string;
}

/** The words an admin reads for a failure. Never the error's own message: that may carry what Keka said. */
export function failureSummary(e: unknown): { summary: string; code: string; status?: number } {
  if (e instanceof KekaError) {
    const code = `keka_${e.code}`;
    const status = e.status === undefined ? {} : { status: e.status };
    switch (e.code) {
      case 'forbidden':
        // Keka answers 403 when the API key lacks the "Employee And Org Information" scope. Retrying does not help until it is granted.
        return { summary: 'Keka refused access: the API key lacks the Employee And Org Information scope.', code, ...status };
      case 'redirected':
        return { summary: 'Keka answered with a redirect, which is not followed; check the company address.', code, ...status };
      case 'not_configured':
        return { summary: "Keka's API credentials are not set on this site.", code, ...status };
      case 'token_refused':
      case 'unauthorized':
        return { summary: "Keka did not accept this site's API credentials.", code, ...status };
      case 'rate_limited':
        return { summary: 'Keka asked us to slow down; it will be tried again.', code, ...status };
      case 'bad_response':
        return { summary: 'Keka answered in a form we could not read.', code, ...status };
      default:
        return { summary: 'Keka could not be reached; it will be tried again.', code, ...status };
    }
  }
  return { summary: 'This event could not be applied; it will be tried again.', code: isAppError(e) ? e.code.toLowerCase() : 'error' };
}

/**
 * Processes one verified webhook delivery. `ctx` is the system's (an admin context with no person ref and no session).
 * Never throws for a failed apply: the failure is recorded (in a second write, so a failed write is still on the log) and
 * returned as `failed`. It throws only if even that cannot be recorded, and the route then answers 500 so Keka retries.
 */
export async function ingestKekaEvent(ctx: WsContext, client: KekaClient, input: { readonly employeeId: string; readonly eventType: string }): Promise<KekaIngestResult> {
  const info: EventInfo = { eventType: input.eventType, hrSystemId: input.employeeId };
  const kind: PilotKekaEventKind | null = classifyKekaEvent(input.eventType);
  if (kind === null) {
    const summary = 'Ignored: this event type is not in the mapping.';
    await record(ctx, info, 'needs_review', summary, { ignored: true });
    return { status: 'needs_review', ignored: true, summary };
  }
  try {
    let body: unknown;
    try {
      body = await client.get(`/hris/employees/${encodeURIComponent(input.employeeId)}`);
    } catch (e) {
      if (e instanceof KekaError && e.code === 'not_found') {
        const summary = 'Keka has no employee with this id.';
        await record(ctx, info, 'needs_review', summary, { reason: 'not_found_in_keka' });
        return { status: 'needs_review', ignored: false, summary };
      }
      throw e;
    }
    const emp = parseKekaEmployee(body);
    if (emp === null) throw new KekaError('bad_response');
    const out = await applyKekaEmployee(ctx, kind, emp, info);
    return { status: out.status, ignored: false, summary: out.summary };
  } catch (e) {
    const { summary, code, status } = failureSummary(e);
    log.warn('keka.ingest_failed', { code, ...(status === undefined ? {} : { status }), reason: isAppError(e) ? e.reason : undefined });
    await wsWrite(ctx, [eventStmt(ctx, info, 'failed', summary, { code, ...(status === undefined ? {} : { status }) })]);
    return { status: 'failed', ignored: false, summary };
  }
}

export async function listKekaEvents(
  ctx: WsContext,
  filters: { status?: PilotKekaEventStatus | undefined; limit?: string | undefined },
): Promise<{ items: PilotKekaEventItem[] }> {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
  const limit = Math.min(200, Math.max(1, Number(filters.limit ?? '50') || 50));
  const where = filters.status === undefined ? '' : 'WHERE status = :status';
  const rows = await wsAll<Record<string, unknown>>(
    ctx,
    `SELECT id, event_id, event_type, hr_system_id, status, summary, details_json, received_at, processed_at
       FROM pilot_keka_event ${where} ORDER BY received_at DESC, id DESC LIMIT :limit`,
    filters.status === undefined ? { limit } : { status: filters.status, limit },
  );
  return {
    items: rows.map((r) => {
      let details: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(String(r.details_json ?? '{}'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) details = parsed as Record<string, unknown>;
      } catch {
        details = {};
      }
      return {
        id: String(r.id),
        eventId: String(r.event_id),
        eventType: String(r.event_type),
        hrSystemId: r.hr_system_id === null || r.hr_system_id === undefined ? null : String(r.hr_system_id),
        status: r.status as PilotKekaEventStatus,
        summary: String(r.summary),
        details,
        receivedAt: String(r.received_at),
        processedAt: r.processed_at === null || r.processed_at === undefined ? null : String(r.processed_at),
      };
    }),
  };
}
