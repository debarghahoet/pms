// The Keka integration's contracts (pilot branch only, never merged into main): the webhook Keka calls, and the admin's
// dry-run "sync from Keka" report (API-403), the pilot's department scope (API-412) and the import (API-413). Keka's real payload is three fields, `employeeIndentifier` (sic),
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

/**
 * What can differ between a person in Keka and the PMS (the matching rules, docs/dev/pilot.md). Each is kept for HR admins
 * until a later run no longer finds it or an admin fixes it. None changes anyone's sign-in or access.
 */
export const PILOT_KEKA_MISMATCH_KINDS = [
  'company_code_differs',
  'company_code_taken',
  'email_differs',
  'email_matches_code_differs',
  'code_matches_email_differs',
  'email_linked_elsewhere',
  'email_domain_not_allowed',
  'no_company_code_in_keka',
  /** The person has no address on a company domain, so they are here but cannot sign in yet. Report only. */
  'no_company_address',
] as const;
export type PilotKekaMismatchKind = (typeof PILOT_KEKA_MISMATCH_KINDS)[number];

export const PILOT_KEKA_SYNC_ACTIONS = ['create', 'link', 'update', 'unchanged', 'review', 'skip'] as const;
export const PILOT_KEKA_SYNC_CHANGES = ['department', 'manager', 'companyCode'] as const;

export const PilotKekaSyncItem = z.strictObject({
  hrSystemId: z.string().max(100),
  displayName: z.string().max(200),
  action: z.enum(PILOT_KEKA_SYNC_ACTIONS),
  /** What an apply would change on a person who exists (or set on a new one). */
  changes: z.array(z.enum(PILOT_KEKA_SYNC_CHANGES)),
  /** Why it needs a person's eye, as codes such as `department_unmatched`, `manager_unmatched`, `override_manager`. */
  flags: z.array(z.string().max(60)).max(10),
  /**
   * Whether an import would add, link or update this person (in an import's result: whether it did). A flag alone does not say:
   * a new person may carry one and still be added, and one already here may carry it on every check with nothing to write.
   */
  writes: z.boolean(),
});
export type PilotKekaSyncItem = z.infer<typeof PilotKekaSyncItem>;

/** How long a permanent, full-time employee must have been with us to be a pilot member (the owner's definition of "completed probation"). */
export const PILOT_MIN_TENURE_MONTHS = 3;

/** API-412: the Keka departments the pilot covers. Exactly this list: a department linked before and not named here is unlinked. */
export const PilotKekaScopeBody = z.strictObject({ kekaDepartmentIds: z.array(z.string().trim().min(1).max(100)).max(20) });
export type PilotKekaScopeBody = z.infer<typeof PilotKekaScopeBody>;

const PilotKekaScopeDepartment = z.strictObject({
  kekaId: z.string().max(100),
  name: z.string().max(200),
  departmentId: Id,
});

/** API-412 reads Keka's departments only (it allows 50 requests a minute), so it counts nobody: the preview does. */
export const PilotKekaScope = z.strictObject({ departments: z.array(PilotKekaScopeDepartment).max(20) });
export type PilotKekaScope = z.infer<typeof PilotKekaScope>;

/** One pilot department in the preview: who is in it in Keka, who is a member, and why the rest are not (they add up to `working`). */
export const PilotKekaScopeReport = PilotKekaScopeDepartment.extend({
  /** Working employees of that Keka department. */
  working: Count,
  members: Count,
  excluded: z.strictObject({ intern: Count, partTime: Count, under3Months: Count }),
  /** Permanent, full-time people whose Keka `inProbation` flag says otherwise than the three-month rule. The flag is not used. */
  probationFlagDisagrees: Count,
});
export type PilotKekaScopeReport = z.infer<typeof PilotKekaScopeReport>;

/** A top-level Keka department the admin may put in the pilot. */
export const PilotKekaDepartmentChoice = z.strictObject({ kekaId: z.string().max(100), name: z.string().max(200), working: Count });
export type PilotKekaDepartmentChoice = z.infer<typeof PilotKekaDepartmentChoice>;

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
  /** The pilot's departments; empty while none is chosen. `people` and `items` cover only members and pilot managers. */
  scope: z.array(PilotKekaScopeReport).max(20),
  /** Everyone above a member, to the top, who is not a member themselves, imported so the whole line is here. */
  managersFromOutside: Count,
  /** How many people in this check have each mismatch; only the kinds found. */
  matching: z.array(z.strictObject({ kind: z.enum(PILOT_KEKA_MISMATCH_KINDS), count: Count })).max(PILOT_KEKA_MISMATCH_KINDS.length).optional(),
  /** Every top-level Keka department, for the picker. */
  choices: z.array(PilotKekaDepartmentChoice).max(500),
});
export type PilotKekaSyncReport = z.infer<typeof PilotKekaSyncReport>;

/** API-413: what the import did. Each person is counted once: a person needing a look counts as `review` even if created. */
export const PilotKekaImportResult = z.strictObject({
  created: Count,
  linked: Count,
  updated: Count,
  unchanged: Count,
  review: Count,
  failed: Count,
  /** Only the people who need a look or failed (failed ones carry the flag `failed`). */
  items: z.array(PilotKekaSyncItem).max(1000),
  /** True when Keka or the run had more people than one run handles: run it again. */
  truncated: z.boolean(),
});
export type PilotKekaImportResult = z.infer<typeof PilotKekaImportResult>;

/** API-415 lists at most this many open mismatches. */
export const PILOT_KEKA_MISMATCHES_MAX = 1000;

/** One open mismatch, for HR admins only. The Keka fields are what Keka said when it was last found. */
export const PilotKekaMismatch = z.strictObject({
  hrSystemId: z.string().max(100),
  kind: z.enum(PILOT_KEKA_MISMATCH_KINDS),
  /** The person here it is about, if there is one, with their name here. */
  personId: Id.nullable(),
  personName: z.string().max(120).nullable(),
  kekaName: z.string().max(200),
  kekaCode: z.string().max(40).nullable(),
  kekaEmail: z.string().max(254).nullable(),
  foundAt: Instant,
});
export type PilotKekaMismatch = z.infer<typeof PilotKekaMismatch>;

/** API-415: the open mismatches, the oldest first, and how many there are. */
export const PilotKekaMismatches = z.strictObject({ items: z.array(PilotKekaMismatch).max(PILOT_KEKA_MISMATCHES_MAX), total: Count });
export type PilotKekaMismatches = z.infer<typeof PilotKekaMismatches>;

/** API-404: the new row's outcome, from re-processing one event row. */
export const PilotKekaReplayResult = z.strictObject({ status: PilotKekaEventStatus, summary: z.string().max(300) });
export type PilotKekaReplayResult = z.infer<typeof PilotKekaReplayResult>;

export const PILOT_KEKA_ENDPOINTS = {
  'API-403': { id: 'API-403', method: 'POST', path: '/api/v1/pilot/org/keka/sync-preview', response: PilotKekaSyncReport },
  /** An admin re-processes one `failed` or `needs_review` event: Keka's current state for that employee is applied again. */
  'API-404': { id: 'API-404', method: 'POST', path: '/api/v1/pilot/org/keka/events/:id/replay', params: z.strictObject({ id: Id }), response: PilotKekaReplayResult },
  /** Admin only: makes the pilot's departments exactly the named top-level Keka departments. */
  'API-412': { id: 'API-412', method: 'POST', path: '/api/v1/pilot/org/keka/departments', body: PilotKekaScopeBody, response: PilotKekaScope },
  /** Admin only: creates, links and updates the pilot's members and the managers above them. Deactivates nobody and sends no email. */
  'API-413': { id: 'API-413', method: 'POST', path: '/api/v1/pilot/org/keka/import', body: z.strictObject({}), response: PilotKekaImportResult },
  /** Admin only: the Keka matching mismatches still open. */
  'API-415': { id: 'API-415', method: 'GET', path: '/api/v1/pilot/org/keka/mismatches', response: PilotKekaMismatches },
} as const satisfies Record<string, WsEndpoint>;
