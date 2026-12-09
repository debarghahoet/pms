// The workspace's shared contracts (API-340 to API-349): what every workspace module's contract file builds on (the
// endpoint shape, a person as lists show them, numbers in thousandths, question sets and the grade scale), and the
// two org endpoints every screen uses: who am I in the organisation, and the people picker.
import { z } from 'zod';
import { type Endpoint, Id } from './http.ts';
import { DisplayName, OrgUnitName } from './refs.ts';
import { WS_PERFORMANCE_BAND, WS_QUESTION_KIND } from './ws-enums.ts';

/**
 * One workspace catalogue entry. Only GET and POST (the route registry serves nothing else), and always a JSON
 * answer. Path parameters are named in letters only (`:id`, `:itemId`) and `params` is a strict object of exactly
 * those names; a GET has no `body`.
 */
export interface WsEndpoint extends Endpoint {
  readonly method: 'GET' | 'POST';
  readonly response: z.ZodType;
}

/**
 * A number stored and sent as an integer in thousandths, so no float ever reaches the database: 12.5 is 12500 and
 * 40% is 40000. `toThousandths` and `fromThousandths` convert at the edge of a form or a label.
 */
export const Thousandths = z.int().min(-1_000_000_000_000).max(1_000_000_000_000);
export type Thousandths = z.infer<typeof Thousandths>;
export const toThousandths = (value: number): number => Math.round(value * 1000);
export const fromThousandths = (value: number): number => value / 1000;

/** A person as a list, a picker or a card names them. `designation` and `department` are null until HR fills them. */
export const WsPerson = z.strictObject({
  id: Id,
  displayName: DisplayName,
  designation: z.string().max(120).nullable(),
  department: z.strictObject({ id: Id, name: OrgUnitName }).nullable(),
});
export type WsPerson = z.infer<typeof WsPerson>;

/** A question of a 360 or review question set. A rating is 1 to 5, 5 the best. */
export const WsQuestion = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  kind: z.enum(WS_QUESTION_KIND),
  text: z.string().trim().min(1).max(300),
  required: z.boolean(),
});
export type WsQuestion = z.infer<typeof WsQuestion>;
export const WsQuestionSet = z.array(WsQuestion).min(1).max(20);
export type WsQuestionSet = z.infer<typeof WsQuestionSet>;

/** One answer to a `WsQuestion`: a rating for a rating question, text for a text question. */
export const WsAnswer = z.strictObject({
  questionId: WsQuestion.shape.id,
  rating: z.int().min(1).max(5).nullable(),
  text: z.string().max(4000).nullable(),
});
export type WsAnswer = z.infer<typeof WsAnswer>;

/**
 * A performance grade. The scale lists them best first. `band` places the grade on the performance axis of a
 * performance and potential grid; `expectedShare` is the share of people expected to get it, a whole percent, or null
 * when the scale sets no expectation (the default scale's shares add up to 100).
 */
export const WsGrade = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().trim().min(1).max(60),
  description: z.string().max(300),
  band: z.enum(WS_PERFORMANCE_BAND),
  expectedShare: z.int().min(0).max(100).nullable(),
});
export type WsGrade = z.infer<typeof WsGrade>;
export const WsGradeScale = z.array(WsGrade).min(2).max(10);
export type WsGradeScale = z.infer<typeof WsGradeScale>;

/** API-340: the signed-in person in the organisation. */
export const WsOrgMe = z.strictObject({
  me: WsPerson,
  /** Their current primary manager, or null at the top. */
  manager: WsPerson.nullable(),
  directReports: z.array(WsPerson).max(500),
  /** Holds the hr_admin role today. */
  isAdmin: z.boolean(),
  /** Has at least one direct report today. */
  isManager: z.boolean(),
});
export type WsOrgMe = z.infer<typeof WsOrgMe>;

/** API-341's query: `q` matches the start of any word of the name, or the start of the work email. */
export const WsPeopleQuery = z.strictObject({ q: z.string().trim().max(80).optional() });
/** API-341: active people for a picker, by name, at most 50. */
export const WsPeopleList = z.strictObject({ items: z.array(WsPerson).max(50) });
export type WsPeopleList = z.infer<typeof WsPeopleList>;

export const WS_ORG_ENDPOINTS = {
  'API-340': { id: 'API-340', method: 'GET', path: '/api/v1/org/me', response: WsOrgMe },
  'API-341': { id: 'API-341', method: 'GET', path: '/api/v1/org/people', query: WsPeopleQuery, response: WsPeopleList },
} as const satisfies Record<string, WsEndpoint>;
