// Quantitative targets (API-220 to API-239; paths under /api/v1/targets): for roles measured on numbers. A target belongs
// to one person and one period; people add dated entries, and the achievement is the entries' aggregate against the target.
// There is no incentive or payout calculation anywhere. Every name here starts with `WsTarget`, as the index re-exports
// every contract file with `export *` (docs/dev/workspace.md).
//
// Numbers are integers in thousandths (`Thousandths` in ws-org.ts): 12.5 rupees is 12500, 40 percent is 40000.
import { z } from 'zod';
import { BusinessDate, EmptyBody, Id, Instant } from './http.ts';
import { DisplayName, OrgUnitName } from './refs.ts';
import { WS_OBJECTIVE_LEVEL, WS_TARGET_AGGREGATION, WS_TARGET_CADENCE, WS_TARGET_DIRECTION, WS_TARGET_STATE, WS_TARGET_UNIT } from './ws-enums.ts';
import { type WsEndpoint, WsPerson } from './ws-org.ts';

export const WS_TARGET_PACE = ['ahead', 'on_pace', 'behind'] as const;
/** Which targets a list shows: active ones whose period has not ended, active ones whose period has, or archived ones. */
export const WS_TARGET_SCOPE = ['current', 'past', 'archived'] as const;

/** The longest period a target may span, in days: one entry a day then stays well inside the detail's 500 entries. */
export const WS_TARGET_MAX_PERIOD_DAYS = 400;
/** The most people one request may set a target for. */
export const WS_TARGET_MAX_SUBJECTS = 25;

/** Where an achievement percentage stops counting up. */
export const WS_TARGET_ACHIEVEMENT_CAP = 999;

const Metric = z.string().trim().min(1).max(120);
const PeriodLabel = z.string().trim().min(1).max(40);
/** A target's value: positive, so an achievement against it is defined (lower is better divides by the actual). */
export const WsTargetValue = z.int().min(1).max(1_000_000_000_000);
/** One entry's value: zero or more, up to a hundred million units. */
export const WsTargetEntryValue = z.int().min(0).max(100_000_000_000);

export const WsTargetUnit = z.enum(WS_TARGET_UNIT);
export const WsTargetDirection = z.enum(WS_TARGET_DIRECTION);
export const WsTargetAggregation = z.enum(WS_TARGET_AGGREGATION);
export const WsTargetCadence = z.enum(WS_TARGET_CADENCE);
export const WsTargetPace = z.enum(WS_TARGET_PACE);
export const WsTargetScope = z.enum(WS_TARGET_SCOPE);
export type WsTargetPace = z.infer<typeof WsTargetPace>;
export type WsTargetScope = z.infer<typeof WsTargetScope>;
export type WsTargetUnit = z.infer<typeof WsTargetUnit>;

/** The goal a target counts toward, as a target names it: enough to say it and to open it. */
export const WsTargetGoal = z.strictObject({ id: Id, title: z.string(), level: z.enum(WS_OBJECTIVE_LEVEL) });
export type WsTargetGoal = z.infer<typeof WsTargetGoal>;

/** A target as lists and cards show it: its definition, and how it stands today. */
export const WsTarget = z.strictObject({
  id: Id,
  subject: WsPerson,
  setBy: z.strictObject({ id: Id, displayName: DisplayName }),
  metricName: Metric,
  unit: WsTargetUnit,
  direction: WsTargetDirection,
  aggregation: WsTargetAggregation,
  cadence: WsTargetCadence,
  periodLabel: PeriodLabel,
  periodFrom: BusinessDate,
  periodTo: BusinessDate,
  targetValue: WsTargetValue,
  state: z.enum(WS_TARGET_STATE),
  /** The goal it counts toward, or null: its achievement (up to 100) is part of that goal's progress. */
  goal: WsTargetGoal.nullable(),
  /** The entries' aggregate (sum, latest or average), or null while there are no entries. */
  actualValue: z.int().nullable(),
  /** The actual against the target as a whole percent (the target against the actual when lower is better), at most 999. */
  achievementPercent: z.int().min(0).max(WS_TARGET_ACHIEVEMENT_CAP),
  /** The share of the period gone by today, a whole percent: 0 before it starts, 100 once it has ended. */
  elapsedPercent: z.int().min(0).max(100),
  /** Ahead, on pace or behind; null before the period starts. See modules/workspace/targets/measure.ts for the rule. */
  pace: WsTargetPace.nullable(),
  entryCount: z.int().min(0),
  lastEntryOn: BusinessDate.nullable(),
  /** The cadence's next entry is overdue: an active target inside its period whose last entry is older than the cadence. */
  entryDue: z.boolean(),
  /** The last entries' values, oldest first, at most 12, for a trend line. */
  trend: z.array(WsTargetEntryValue).max(12),
});
export type WsTarget = z.infer<typeof WsTarget>;

const Person = z.strictObject({ id: Id, displayName: DisplayName });

export const WsTargetEntry = z.strictObject({
  id: Id,
  entryOn: BusinessDate,
  value: WsTargetEntryValue,
  note: z.string().max(500),
  enteredBy: Person,
  updatedAt: Instant,
});
export type WsTargetEntry = z.infer<typeof WsTargetEntry>;

/** One line of a target's change log: what changed in its definition, never an entry's note. */
export const WsTargetChange = z.strictObject({
  id: Id,
  summary: z.string().max(300),
  createdAt: Instant,
  actor: Person.nullable(),
});
export type WsTargetChange = z.infer<typeof WsTargetChange>;

/** API-220's query. */
export const WsTargetMineQuery = z.strictObject({ scope: WsTargetScope.default('current') });
/** API-221's query: `departmentId` narrows to a department's people. */
export const WsTargetTeamQuery = z.strictObject({ scope: WsTargetScope.default('current'), departmentId: Id.optional() });

/** API-220: the signed-in person's own targets, newest period first, at most 200. */
export const WsTargetMine = z.strictObject({ items: z.array(WsTarget).max(200), truncated: z.boolean() });
export type WsTargetMine = z.infer<typeof WsTargetMine>;

/**
 * API-221: the targets of the caller's reports (every report, at any depth), or of everyone for an admin, by person then
 * newest period, at most 300. `departments` is the admin's filter list and empty for anyone else.
 */
export const WsTargetTeam = z.strictObject({
  items: z.array(WsTarget).max(300),
  truncated: z.boolean(),
  departments: z.array(z.strictObject({ id: Id, name: OrgUnitName })).max(200),
});
export type WsTargetTeam = z.infer<typeof WsTargetTeam>;

/** API-222: the people the caller may set targets for (their reports; everyone for an admin), by name, at most 500. */
export const WsTargetSubjects = z.strictObject({ items: z.array(WsPerson).max(500) });
export type WsTargetSubjects = z.infer<typeof WsTargetSubjects>;

export const WsTargetParams = z.strictObject({ id: Id });

/** API-223: one target with its entries (newest date first), its change log and what the caller may do with it. */
export const WsTargetDetail = z.strictObject({
  target: WsTarget,
  entries: z.array(WsTargetEntry).max(500),
  changes: z.array(WsTargetChange).max(20),
  /** The caller may edit or archive it: anyone up the subject's manager chain, or an admin. */
  canEdit: z.boolean(),
  /** The caller may add entries: the subject, their manager chain, or an admin. */
  canEnter: z.boolean(),
});
export type WsTargetDetail = z.infer<typeof WsTargetDetail>;

/** What defines a target, for a create and an update alike. The period is at most `WS_TARGET_MAX_PERIOD_DAYS` days. */
const fields = {
  metricName: Metric,
  unit: WsTargetUnit,
  direction: WsTargetDirection,
  aggregation: WsTargetAggregation,
  cadence: WsTargetCadence,
  periodLabel: PeriodLabel,
  periodFrom: BusinessDate,
  periodTo: BusinessDate,
  targetValue: WsTargetValue,
};
/**
 * The goal a target counts toward: optional, one at most. Omitted it leaves a target's goal as it is (a new target has none); null takes it off. The goal must be an
 * active one the caller may read, whose quarter overlaps the target's period, and that the person the target is set for works toward: their own goal, a goal of their
 * department, or a company goal.
 */
const goalLink = { objectiveId: Id.nullable().optional() };
const periodInOrder = (value: { periodFrom: string; periodTo: string }): boolean => value.periodTo >= value.periodFrom;
const PERIOD_ISSUE = { message: 'The period must end on or after the day it starts.', path: ['periodTo'] };

/** API-224's body: one definition for 1 to 25 people, who each get their own target. */
export const WsTargetCreate = z
  .strictObject({ subjectPersonIds: z.array(Id).min(1).max(WS_TARGET_MAX_SUBJECTS), ...fields, ...goalLink })
  .refine(periodInOrder, PERIOD_ISSUE)
  .refine((value) => new Set(value.subjectPersonIds).size === value.subjectPersonIds.length, { message: 'Name each person once.', path: ['subjectPersonIds'] });
export type WsTargetCreate = z.infer<typeof WsTargetCreate>;
export const WsTargetCreated = z.strictObject({ ids: z.array(Id).min(1).max(WS_TARGET_MAX_SUBJECTS) });

/** API-225's body: the whole definition again. The person it belongs to never changes. */
export const WsTargetUpdate = z.strictObject({ ...fields, ...goalLink }).refine(periodInOrder, PERIOD_ISSUE);
export type WsTargetUpdate = z.infer<typeof WsTargetUpdate>;
export const WsTargetSaved = z.strictObject({ id: Id });

/** API-227's body: a value for a date, which replaces any earlier entry for that date. */
export const WsTargetEntryBody = z.strictObject({ entryOn: BusinessDate, value: WsTargetEntryValue, note: z.string().trim().max(500).default('') });
export type WsTargetEntryBody = z.infer<typeof WsTargetEntryBody>;
export const WsTargetEntrySaved = z.strictObject({ id: Id, replaced: z.boolean() });
export type WsTargetEntrySaved = z.infer<typeof WsTargetEntrySaved>;

/** API-228's query: who the target is for (up to 25 ids, comma-separated) and the period it covers. */
export const WsTargetGoalsQuery = z.strictObject({
  subjectPersonIds: z.string().regex(new RegExp(`^[0-9a-fA-F-]{36}(,[0-9a-fA-F-]{36}){0,${WS_TARGET_MAX_SUBJECTS - 1}}$`)),
  periodFrom: BusinessDate,
  periodTo: BusinessDate,
});
export type WsTargetGoalsQuery = z.infer<typeof WsTargetGoalsQuery>;

/** A goal a target may count toward, with the name of its level: "Company", the department's name, or the person's own. */
export const WsTargetGoalChoice = z.strictObject({
  id: Id,
  title: z.string(),
  level: z.enum(WS_OBJECTIVE_LEVEL),
  /** The department's name for a department goal; null for the others. */
  departmentName: OrgUnitName.nullable(),
  periodKey: z.string(),
});
export type WsTargetGoalChoice = z.infer<typeof WsTargetGoalChoice>;
/** API-228: the goals the target may count toward, for these people and this period, by level (company first) then title, at most 200. */
export const WsTargetGoalChoices = z.strictObject({ items: z.array(WsTargetGoalChoice).max(200) });
export type WsTargetGoalChoices = z.infer<typeof WsTargetGoalChoices>;

export const WS_TARGETS_ENDPOINTS = {
  'API-220': { id: 'API-220', method: 'GET', path: '/api/v1/targets/mine', query: WsTargetMineQuery, response: WsTargetMine },
  'API-221': { id: 'API-221', method: 'GET', path: '/api/v1/targets/team', query: WsTargetTeamQuery, response: WsTargetTeam },
  'API-222': { id: 'API-222', method: 'GET', path: '/api/v1/targets/subjects', response: WsTargetSubjects },
  'API-223': { id: 'API-223', method: 'GET', path: '/api/v1/targets/records/:id', params: WsTargetParams, response: WsTargetDetail },
  'API-224': { id: 'API-224', method: 'POST', path: '/api/v1/targets/create', body: WsTargetCreate, response: WsTargetCreated },
  'API-225': { id: 'API-225', method: 'POST', path: '/api/v1/targets/records/:id/update', params: WsTargetParams, body: WsTargetUpdate, response: WsTargetSaved },
  'API-226': { id: 'API-226', method: 'POST', path: '/api/v1/targets/records/:id/archive', params: WsTargetParams, body: EmptyBody, response: WsTargetSaved },
  'API-227': { id: 'API-227', method: 'POST', path: '/api/v1/targets/records/:id/entries', params: WsTargetParams, body: WsTargetEntryBody, response: WsTargetEntrySaved },
  'API-228': { id: 'API-228', method: 'GET', path: '/api/v1/targets/goals', query: WsTargetGoalsQuery, response: WsTargetGoalChoices },
} as const satisfies Record<string, WsEndpoint>;

/** How far, in percentage points, progress may be from the share of the period gone and still be on pace. The workers and the screens share it. */
export const WS_PACE_MARGIN = 10;
/** How far behind the share of the period gone an average may fall before it counts as off track rather than at risk. */
export const WS_PACE_RED_MARGIN = 25;
