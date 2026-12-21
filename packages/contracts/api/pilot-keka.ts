// The Keka integration's contracts (pilot branch only, never merged into main): the webhook Keka calls, and the admin's
// dry-run "sync from Keka" report (API-403). Keka's real payload is three fields, `employeeIndentifier` (sic),
// `eventType` and `subDomain`, form-encoded per its docs and JSON in its examples, so the webhook accepts both. All
// exported names start with `Pilot` or `PILOT_` to avoid clashes in contracts' `export *`.
import { z } from 'zod';
import { Count, Id, Instant } from './http.ts';
import { PilotKekaEventStatus } from './pilot-org.ts';
import type { WsEndpoint } from './ws-org.ts';

/** The webhook body is three short fields; anything above this is refused before authentication. */
export const PILOT_KEKA_WEBHOOK_MAX_BYTES = 16 * 1024;

/** What the webhook's `eventType` means to us. Keka's own names are mapped to these in modules/pilot/org/keka.ts. */
export const PILOT_KEKA_EVENT_KINDS = ['added', 'updated', 'exited'] as const;
export type PilotKekaEventKind = (typeof PILOT_KEKA_EVENT_KINDS)[number];

/** Keka's own spelling of the field (`employeeIndentifier`) is accepted as well as the correct one. */
function spelledRight(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const o = raw as Record<string, unknown>;
  return { employeeIdentifier: o.employeeIdentifier ?? o.employeeIndentifier, eventType: o.eventType, subDomain: o.subDomain };
}

export const PilotKekaWebhookBody = z.preprocess(
  spelledRight,
  z.strictObject({
    // The id goes into a request path, so it is held to the characters an id has, and never to dots alone (`.` and `..`
    // are path segments that URL normalisation resolves away, so they would fetch the employee list or the API root).
    employeeIdentifier: z.string().trim().min(1).max(100).regex(/^(?!\.+$)[A-Za-z0-9._:-]+$/),
    eventType: z.string().trim().min(1).max(80),
    subDomain: z.string().trim().min(1).max(255),
  }),
);
export type PilotKekaWebhookBody = z.output<typeof PilotKekaWebhookBody>;

export const PILOT_KEKA_SYNC_ACTIONS = ['create', 'link', 'update', 'unchanged', 'review', 'skip'] as const;
export const PILOT_KEKA_SYNC_CHANGES = ['department', 'manager'] as const;

export const PilotKekaSyncItem = z.strictObject({
  hrSystemId: z.string().max(100),
  displayName: z.string().max(200),
  action: z.enum(PILOT_KEKA_SYNC_ACTIONS),
  /** What an apply would change on a person who exists (or set on a new one). */
  changes: z.array(z.enum(PILOT_KEKA_SYNC_CHANGES)),
  /** Why it needs a person's eye, as codes such as `department_unmatched`, `manager_unmatched`, `override_manager`. */
  flags: z.array(z.string().max(60)).max(10),
});
export type PilotKekaSyncItem = z.infer<typeof PilotKekaSyncItem>;

export const PilotKekaSyncReport = z.strictObject({
  generatedAt: Instant,
  /** True when Keka had more records than this report reads (the page cap), so the counts are of the first part. */
  truncated: z.boolean(),
  dryRun: z.literal(true),
  departments: z.strictObject({
    inKeka: Count,
    matched: Count,
    /** Names of Keka departments with no department here (at most 100). Nothing creates them. */
    missing: z.array(z.string().max(120)).max(100),
  }),
  people: z.strictObject({
    inKeka: Count,
    create: Count,
    link: Count,
    update: Count,
    unchanged: Count,
    review: Count,
    skip: Count,
  }),
  /** Everything but `unchanged`, at most 1000. */
  items: z.array(PilotKekaSyncItem).max(1000),
});
export type PilotKekaSyncReport = z.infer<typeof PilotKekaSyncReport>;

/** API-404: the new row's outcome, from re-processing one event row. */
export const PilotKekaReplayResult = z.strictObject({ status: PilotKekaEventStatus, summary: z.string().max(300) });
export type PilotKekaReplayResult = z.infer<typeof PilotKekaReplayResult>;

export const PILOT_KEKA_ENDPOINTS = {
  'API-403': { id: 'API-403', method: 'POST', path: '/api/v1/pilot/org/keka/sync-preview', response: PilotKekaSyncReport },
  /** An admin re-processes one `failed` or `needs_review` event: Keka's current state for that employee is applied again. */
  'API-404': { id: 'API-404', method: 'POST', path: '/api/v1/pilot/org/keka/events/:id/replay', params: z.strictObject({ id: Id }), response: PilotKekaReplayResult },
} as const satisfies Record<string, WsEndpoint>;
