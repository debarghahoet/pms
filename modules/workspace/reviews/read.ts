// What the reviews endpoints share: the review row with its cycle, who may read it, a cycle's grade scale and questions as
// the row holds them, and the per-person due dates.
//
// DUE DATES. `ws_review` has no column for a person's own due date, so an extension is a line in the change log
// (`ws_activity`, entity `review`) whose machine name carries the stage and the date: `self_due:2026-12-20` or
// `mgr_due:2026-12-20`. The latest line for a review and a stage wins. `dueStmt` and `dueFrom` read them, `extensionAction`
// names one (written with `activity()`): nothing else in this module touches those lines. A schema change would replace these.
import {
  type WsReviewCycleBrief,
  type WsReviewGradeRef,
  type WsReviewState,
  WsGradeScale,
  WsQuestionSet,
  wsReviewGradeTier,
} from '@pms/contracts/api';
import { type WsContext, isManagerOf, prepare, type Stmt, wsAll } from '../core/index.ts';

/** A review with its cycle's columns, as REVIEW_SELECT reads it. */
export interface ReviewRow {
  readonly id: string;
  readonly cycle_id: string;
  readonly subject_person_id: string;
  readonly manager_person_id: string | null;
  readonly self_ct: string | null;
  readonly self_submitted_at: string | null;
  readonly manager_ct: string | null;
  readonly manager_submitted_at: string | null;
  readonly proposed_grade: string | null;
  readonly final_grade: string | null;
  readonly proposed_potential: 'low' | 'medium' | 'high' | null;
  readonly final_potential: 'low' | 'medium' | 'high' | null;
  readonly promotion_recommended: number;
  readonly promotion_note_ct: string | null;
  readonly calibration_note_ct: string | null;
  readonly published_at: string | null;
  readonly acknowledged_at: string | null;
  readonly ack_note_ct: string | null;
  readonly cycle_name: string;
  readonly cycle_state: WsReviewState;
  readonly period_from: string;
  readonly period_to: string;
  readonly self_due_on: string | null;
  readonly manager_due_on: string | null;
  readonly grade_scale_json: string;
  readonly questions_json: string;
}

export const REVIEW_SELECT = `SELECT r.id, r.cycle_id, r.subject_person_id, r.manager_person_id, r.self_ct, r.self_submitted_at, r.manager_ct,
  r.manager_submitted_at, r.proposed_grade, r.final_grade, r.proposed_potential, r.final_potential, r.promotion_recommended,
  r.promotion_note_ct, r.calibration_note_ct, r.published_at, r.acknowledged_at, r.ack_note_ct,
  c.name AS cycle_name, c.state AS cycle_state, c.period_from, c.period_to, c.self_due_on, c.manager_due_on, c.grade_scale_json, c.questions_json
  FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id`;

/** The review with this id, or null. */
export async function reviewById(ctx: WsContext, id: string): Promise<ReviewRow | null> {
  return (await wsAll<ReviewRow>(ctx, `${REVIEW_SELECT} WHERE r.id = :id`, { id }))[0] ?? null;
}

/** The cycle's columns of a review row (or of a cycle row selected with the same names), as the contract's brief. */
export function briefOf(row: Pick<ReviewRow, 'cycle_id' | 'cycle_name' | 'cycle_state' | 'period_from' | 'period_to' | 'self_due_on' | 'manager_due_on'>): WsReviewCycleBrief {
  return {
    id: row.cycle_id,
    name: row.cycle_name,
    state: row.cycle_state,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    selfDueOn: row.self_due_on,
    managerDueOn: row.manager_due_on,
  };
}

/** The scale a cycle was made with; empty if its JSON is not one (it never is, the cycle's writer checked it). */
export function scaleOf(json: string): WsGradeScale {
  try {
    const parsed = WsGradeScale.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function questionsOf(json: string): WsQuestionSet {
  try {
    const parsed = WsQuestionSet.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** A grade key as a list shows it: its label in the cycle's scale (the key itself if the scale lost it). */
export function gradeRef(scale: WsGradeScale, key: string | null): WsReviewGradeRef | null {
  if (key === null) return null;
  return { key, label: scale.find((grade) => grade.key === key)?.label ?? key, tier: wsReviewGradeTier(scale, key) };
}

// --- who may read a review ------------------------------------------------------------------------------------------------

export interface Access {
  /** The person reviewed. When true nothing else is: an admin reading their own review is the person and no more. */
  readonly self: boolean;
  readonly recordedManager: boolean;
  /** The recorded manager, or above them in the chain. */
  readonly manager: boolean;
  /** An admin, who is not the person reviewed. */
  readonly admin: boolean;
  /** The manager chain or an admin: the readers of a submitted assessment, grades and potential. */
  readonly privileged: boolean;
}

/**
 * The admin behind a view-as (API-347), when they are the person reviewed: viewing as their own manager, someone above
 * them or another admin must not show them their own unpublished grade, potential, promotion or calibration note, so
 * their own review is held back from every read made through another's eyes, as it is from them directly.
 */
export const viewingOwn = (ctx: WsContext, subjectPersonId: string): boolean => ctx.viewAs !== undefined && ctx.viewAs.adminPersonId === subjectPersonId;

/** The person id a list leaves out (see `viewingOwn`); an empty string, which is no one's id, when nobody is viewing. */
export const viewingAdminId = (ctx: WsContext): string => ctx.viewAs?.adminPersonId ?? '';

/**
 * The caller's basis for a review, or null when they have none (and for a review of a cycle that is still in draft,
 * which only an admin may know of, and for an admin's own review read while they view as someone): the caller then
 * answers NOT_FOUND, as for an id that does not exist. The chain walk is skipped for an admin, who is a reader either way.
 */
export async function accessTo(ctx: WsContext, row: ReviewRow): Promise<Access | null> {
  if (viewingOwn(ctx, row.subject_person_id)) return null;
  const me = ctx.actor.personId;
  const self = row.subject_person_id === me;
  const recordedManager = !self && row.manager_person_id === me;
  const admin = !self && ctx.actor.isAdmin;
  const above = !self && !recordedManager && !admin && row.manager_person_id !== null && (await isManagerOf(ctx, me, row.manager_person_id));
  const manager = recordedManager || above;
  const access: Access = { self, recordedManager, manager, admin, privileged: manager || admin };
  if (!self && !access.privileged) return null;
  if (row.cycle_state === 'draft' && !admin) return null;
  return access;
}

// --- per-person due dates -------------------------------------------------------------------------------------------------

const SELF_DUE = 'self_due:';
const MANAGER_DUE = 'mgr_due:';

export interface Due {
  readonly self: string | null;
  readonly manager: string | null;
}

/** A statement for the extension lines of these reviews, in the order they were written; read with `dueFrom`. */
export function dueStmt(ctx: WsContext, reviewIds: readonly string[]): Stmt {
  return prepare(
    ctx.db,
    `SELECT entity_id, action FROM ws_activity
      WHERE entity_kind = 'review' AND entity_id IN (SELECT value FROM json_each(:ids))
        AND (action LIKE 'self_due:%' OR action LIKE 'mgr_due:%')
      ORDER BY created_at, rowid LIMIT 5000`,
    { ids: JSON.stringify([...new Set(reviewIds)]) },
  );
}

/** Each review's own due dates: the latest extension of a stage, which is always later than the cycle's. */
export function dueFrom(rows: readonly Readonly<Record<string, unknown>>[]): Map<string, { self?: string; manager?: string }> {
  const out = new Map<string, { self?: string; manager?: string }>();
  for (const row of rows) {
    const id = String(row.entity_id);
    const action = String(row.action);
    const entry = out.get(id) ?? {};
    if (action.startsWith(SELF_DUE)) entry.self = action.slice(SELF_DUE.length);
    else if (action.startsWith(MANAGER_DUE)) entry.manager = action.slice(MANAGER_DUE.length);
    out.set(id, entry);
  }
  return out;
}

/** The effective dates of a review: its extension when it has one, otherwise the cycle's. */
export function dueOf(row: Pick<ReviewRow, 'self_due_on' | 'manager_due_on'>, extension: { self?: string; manager?: string } | undefined): Due {
  return { self: extension?.self ?? row.self_due_on, manager: extension?.manager ?? row.manager_due_on };
}

/** The action name an extension line carries. */
export const extensionAction = (kind: 'self' | 'manager', dueOn: string): string => `${kind === 'self' ? SELF_DUE : MANAGER_DUE}${dueOn}`;
