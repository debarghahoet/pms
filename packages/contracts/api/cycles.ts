// The cycle engine's endpoints (WI-LL-13; 08 §7.3, §A4.4): cycles and their windows (API-055 to API-061) on SCR-14,
// and the roster and waivers (API-033 to API-035) on SCR-15. 08 gives the bodies and queries. The views are (proposal):
// built columns that 09's Fields rows, its W-16 wireframe and 05's RPT-05 name. The schemas check shape only: window
// order, a close date after today and the note a waiver `other` needs (REASON_REQUIRED, 422) are the guards'.
import { z } from 'zod';
import { Key } from '../config/common.ts';
import { ASSIGNMENT_KIND, ASSIGNMENT_STATE, CYCLE_KIND, CYCLE_STATE, ELIGIBILITY, PAUSE_WINDOW_KIND, WAIVER_REASON, WAIVER_STATE, WINDOW_KEY, WINDOW_STATE } from '../enums.ts';
import { BusinessDate, Count, type Endpoint, Id, Instant, ListQuery, page, ReasonCode } from './http.ts';
import { OrgUnitRef, PersonRef, ProgrammeRef } from './refs.ts';

/** `cycle.period_key` (CFG-009): a month, a performance year or its quarter or half, or an ISO week (08 §3.7). */
export const PeriodKey = z.string().regex(/^(\d{4}-(0[1-9]|1[0-2])|FY\d{4}(-(Q[1-4]|H[12]))?|\d{4}-W(0[1-9]|[1-4]\d|5[0-3]))$/);
const WindowKey = z.enum(WINDOW_KEY);

/** One `cycle_window`: open ≤ due ≤ grace ≤ close (07 §7.9). */
export const CycleWindow = z.strictObject({
  id: Id,
  key: WindowKey,
  state: z.enum(WINDOW_STATE),
  openAt: Instant,
  dueAt: Instant,
  graceUntil: Instant.nullable(),
  closeAt: Instant,
});

/**
 * SCR-14's pre-open checklist (09 W-16): the guide is published (BR-12), no data issue blocks (BR-05), and every
 * assignment has a reviewer. `count` is the blocking issues or the people without a reviewer.
 */
export const CHECKLIST_ITEMS = ['guide_published', 'no_blocking_data_issues', 'reviewers_resolved'] as const;
export const ChecklistItem = z.strictObject({ item: z.enum(CHECKLIST_ITEMS), ok: z.boolean(), count: Count.nullable() });

/** SCR-14's roster counts, per component: before opening, the live preview (W-16); after, the frozen roster (RPT-05). */
export const RosterCounts = z.strictObject({
  people: Count,
  components: z.array(z.strictObject({ key: Key, eligible: Count, waived: Count })),
});

/** API-055's row: the `cycle` and its programme. */
export const Cycle = z.strictObject({
  id: Id,
  programme: ProgrammeRef,
  kind: z.enum(CYCLE_KIND),
  periodKey: PeriodKey,
  periodFrom: BusinessDate,
  periodTo: BusinessDate,
  state: z.enum(CYCLE_STATE),
  releaseOn: BusinessDate.nullable(), // a rating moment's common release date (PM-13)
  rosterFrozenAt: Instant.nullable(),
  needsExtension: z.boolean(), // a pause left windows to extend (D78, API-059)
});
export type Cycle = z.infer<typeof Cycle>;

/** API-056's cycle "with windows and the open checklist", as SCR-14 shows one; also the answer of API-057, 058 and 061. */
export const CycleDetail = Cycle.extend({
  windows: z.array(CycleWindow),
  departmentHeadReview: z.boolean().nullable(), // a rating moment's department-head review, on or off (PM-12); null otherwise
  rosterCounts: RosterCounts,
  checklist: z.array(ChecklistItem).nullable(), // until the cycle opens
});
export type CycleDetail = z.infer<typeof CycleDetail>;

/** API-055: `?programme&state&kind`. */
export const CycleQuery = ListQuery.extend({ programme: Id.optional(), state: z.enum(CYCLE_STATE).optional(), kind: z.enum(CYCLE_KIND).optional() });

/** API-057 (open now) and API-061 (cancel). */
export const CycleReasonBody = z.strictObject({ reasonCode: ReasonCode });

const someDate = (w: { openAt?: string | undefined; dueAt?: string | undefined; graceUntil?: string | undefined; closeAt?: string | undefined }) =>
  w.openAt !== undefined || w.dueAt !== undefined || w.graceUntil !== undefined || w.closeAt !== undefined;
const unique = <T>(values: readonly T[]) => new Set(values).size === values.length;

/** API-058: new dates for some windows, or the release date, with a reason. The order against today's dates is the guard's. */
export const CycleDatesBody = z
  .strictObject({
    windows: z
      .array(
        z
          .strictObject({ key: WindowKey, openAt: Instant.optional(), dueAt: Instant.optional(), graceUntil: Instant.optional(), closeAt: Instant.optional() })
          .refine(someDate, 'change at least one date'),
      )
      .min(1)
      .refine((ws) => unique(ws.map((w) => w.key)), 'each window once')
      .optional(),
    releaseOn: BusinessDate.optional(),
    reasonCode: ReasonCode,
  })
  .refine((b) => b.windows !== undefined || b.releaseOn !== undefined, { path: ['windows'], error: 'change a window or the release date' });
export type CycleDatesBody = z.infer<typeof CycleDatesBody>;

/** One window whose due or close date fell in the pause, with the dates SCR-14 pre-fills (07 §12.5). */
export const PausedWindow = z.strictObject({
  id: Id,
  cycleId: Id,
  key: WindowKey,
  dueAt: Instant,
  closeAt: Instant,
  suggestedDueAt: Instant,
  suggestedCloseAt: Instant,
});
/** API-059 and API-060: a pause (D78) and the windows it affected. */
export const PauseWindow = z.strictObject({
  id: Id,
  kind: z.enum(PAUSE_WINDOW_KIND),
  fromAt: Instant,
  toAt: Instant.nullable(), // null while the pause lasts
  resolvedAt: Instant.nullable(),
  windows: z.array(PausedWindow),
});
export type PauseWindow = z.infer<typeof PauseWindow>;

/** API-060: the new dates, window by window, with a reason. */
export const PauseExtendBody = z.strictObject({
  windows: z
    .array(z.strictObject({ id: Id, dueAt: Instant, closeAt: Instant }))
    .min(1)
    .max(100)
    .refine((ws) => unique(ws.map((w) => w.id)), 'each window once'),
  reasonCode: ReasonCode,
});

/** An assignment as metadata: API-035's answer, and each chip on SCR-15. */
export const Assignment = z.strictObject({
  id: Id,
  cycleId: Id,
  componentKey: Key,
  kind: z.enum(ASSIGNMENT_KIND),
  subjectId: Id,
  accountableId: Id,
  state: z.enum(ASSIGNMENT_STATE),
  dueAt: Instant,
  closeAt: Instant,
  submittedAt: Instant.nullable(),
});
export type Assignment = z.infer<typeof Assignment>;

/** A waiver's scope: one component, or `*` for the whole cycle (B-15). */
export const WaiverScope = z.union([Key, z.literal('*')]);
/** The line that goes with a waiver's reason category (SCR-15) (proposal: 300 characters, as 08's other notes). */
export const WaiverNote = z.string().trim().min(1).max(300);

/** API-034: the assignment, or the cycle and the person for every open assignment of theirs (B-15). */
export const WaiverBody = z
  .strictObject({
    assignmentId: Id.optional(),
    cycleId: Id.optional(),
    personId: Id.optional(),
    reasonCode: z.enum(WAIVER_REASON),
    note: WaiverNote.optional(),
  })
  .refine((b) => b.assignmentId === undefined || (b.cycleId === undefined && b.personId === undefined), {
    path: ['assignmentId'],
    error: 'an assignment, or a cycle and a person, not both',
  })
  .refine((b) => b.assignmentId !== undefined || b.cycleId !== undefined, { path: ['cycleId'], error: 'name the assignment, or the cycle and the person' })
  .refine((b) => b.assignmentId !== undefined || b.personId !== undefined, { path: ['personId'], error: 'name the assignment, or the cycle and the person' });
export type WaiverBody = z.infer<typeof WaiverBody>;

/** API-034's answer. The reason and note are restricted metadata (06 §7.1): the HR admin who waived sees them. */
export const Waiver = z.strictObject({
  id: Id,
  cycleId: Id,
  personId: Id,
  componentKey: WaiverScope,
  reasonCode: z.enum(WAIVER_REASON),
  note: WaiverNote.nullable(),
  state: z.enum(WAIVER_STATE),
  waivedAt: Instant,
});
export type Waiver = z.infer<typeof Waiver>;

/** API-035: the reopened assignment closes on `closeOn`, which the guard needs to be after today (B-16). */
export const WaiverReopenBody = z.strictObject({ reasonCode: ReasonCode, closeOn: BusinessDate });

/** API-033: `?state&eligibility`; `state` filters by assignment state. */
export const RosterQuery = ListQuery.extend({ state: z.enum(ASSIGNMENT_STATE).optional(), eligibility: z.enum(ELIGIBILITY).optional() });

/**
 * One person on SCR-15 (RPT-05). A waiver's reason is restricted metadata: HR sees it on this screen and the
 * programme owner doesn't (SCR-15), so `reason` is left out for them.
 */
export const RosterRow = z.strictObject({
  person: PersonRef,
  department: OrgUnitRef.nullable(), // as of the reference date
  primaryManager: PersonRef.nullable(),
  reviewer: PersonRef.nullable(),
  reviewerOverride: z.boolean(),
  joinedOn: BusinessDate.nullable(),
  tenureDays: Count.nullable(), // on the reference date
  eligibility: z.enum(ELIGIBILITY),
  profileKey: Key.nullable(), // the pods' scorecard profile (PM-15)
  addedAfterFreeze: z.boolean(),
  assignments: z.array(Assignment.pick({ id: true, componentKey: true, kind: true, state: true, dueAt: true, closeAt: true })),
  waivers: z.array(
    z.strictObject({
      id: Id,
      componentKey: WaiverScope,
      state: z.enum(WAIVER_STATE),
      reason: z.strictObject({ code: z.enum(WAIVER_REASON), note: WaiverNote.nullable() }).optional(),
    }),
  ),
});
export type RosterRow = z.infer<typeof RosterRow>;

const CycleParams = z.strictObject({ id: Id });

export const CYCLE_ENDPOINTS = {
  'API-033': { id: 'API-033', method: 'GET', path: '/api/v1/cycles/:id/roster', params: CycleParams, query: RosterQuery, response: page(RosterRow) },
  'API-034': { id: 'API-034', method: 'POST', path: '/api/v1/waivers', body: WaiverBody, response: Waiver },
  'API-035': { id: 'API-035', method: 'POST', path: '/api/v1/waivers/:id/reopen', params: z.strictObject({ id: Id }), body: WaiverReopenBody, response: Assignment },
  'API-055': { id: 'API-055', method: 'GET', path: '/api/v1/cycles', query: CycleQuery, response: page(Cycle) },
  'API-056': { id: 'API-056', method: 'GET', path: '/api/v1/cycles/:id', params: CycleParams, response: CycleDetail },
  'API-057': { id: 'API-057', method: 'POST', path: '/api/v1/cycles/:id/open-now', params: CycleParams, body: CycleReasonBody, response: CycleDetail },
  'API-058': { id: 'API-058', method: 'PATCH', path: '/api/v1/cycles/:id', params: CycleParams, body: CycleDatesBody, response: CycleDetail },
  'API-059': { id: 'API-059', method: 'GET', path: '/api/v1/pause-windows/:id', params: z.strictObject({ id: Id }), response: PauseWindow },
  'API-060': { id: 'API-060', method: 'POST', path: '/api/v1/pause-windows/:id/extend', params: z.strictObject({ id: Id }), body: PauseExtendBody, response: PauseWindow },
  'API-061': { id: 'API-061', method: 'POST', path: '/api/v1/cycles/:id/cancel', params: CycleParams, body: CycleReasonBody, response: CycleDetail },
} as const satisfies Record<string, Endpoint>;
