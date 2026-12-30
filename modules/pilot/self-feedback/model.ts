// Self feedback's rows and how they read (docs/dev/pilot.md). One table, `pilot_self_feedback`: an open request
// (`requested`), a submission (`submitted`), or a request its asker withdrew (`cancelled`, never shown). Every free text is
// sealed and bound to its row and column, so a value copied to another row fails to open.
import {
  PILOT_SF_LEGACY_QUESTIONS,
  type PilotSelfFeedback,
  PilotSelfFeedbackAnswers,
  type PilotSelfFeedbackAnswers as Answers,
  type PilotSfQuestion,
  type PilotSfQuestionRef,
} from '@pms/contracts/api';
import {
  type WsContext,
  managerOf,
  open,
  openJson,
  openOrNull,
  peopleByIds,
  seal,
  sealJson,
  wsAll,
  wsFirst,
  type WsSealedAt,
} from '@pms/workspace';

export const TABLE = 'pilot_self_feedback';
export const QUESTION_TABLE = 'pilot_sf_question';

export interface SelfFeedbackRow {
  id: string;
  person_id: string;
  requested_by: string | null;
  request_note_ct: string | null;
  requested_at: string | null;
  state: 'requested' | 'submitted' | 'cancelled';
  answers_ct: string | null;
  submitted_at: string | null;
  reply_ct: string | null;
  replied_by: string | null;
  replied_at: string | null;
  version: number;
}

export const COLUMNS = `id, person_id, requested_by, request_note_ct, requested_at, state, answers_ct, submitted_at, reply_ct, replied_by, replied_at, version`;

const at = (column: string, rowId: string): WsSealedAt => ({ table: TABLE, column, rowId });
export const noteAt = (rowId: string) => at('request_note_ct', rowId);
export const answersAt = (rowId: string) => at('answers_ct', rowId);
export const replyAt = (rowId: string) => at('reply_ct', rowId);

export const sealNote = (ctx: WsContext, rowId: string, note: string) => seal(ctx, note, noteAt(rowId));
export const sealAnswers = (ctx: WsContext, rowId: string, answers: Answers) => sealJson(ctx, answers, answersAt(rowId));
export const sealReply = (ctx: WsContext, rowId: string, comment: string) => seal(ctx, comment, replyAt(rowId));

export const loadRow = (ctx: WsContext, id: string): Promise<SelfFeedbackRow | null> =>
  wsFirst<SelfFeedbackRow>(ctx, `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = :id`, { id });

/** The open request for a person, if any (the database allows one at a time: the ask is guarded). */
export const openRequestOf = (ctx: WsContext, personId: string): Promise<SelfFeedbackRow | null> =>
  wsFirst<SelfFeedbackRow>(ctx, `SELECT ${COLUMNS} FROM ${TABLE} WHERE person_id = :p AND state = 'requested' ORDER BY requested_at DESC LIMIT 1`, { p: personId });

/** A person's submissions, newest first. */
export const submissionsOf = (ctx: WsContext, personId: string): Promise<SelfFeedbackRow[]> =>
  wsAll<SelfFeedbackRow>(ctx, `SELECT ${COLUMNS} FROM ${TABLE} WHERE person_id = :p AND state = 'submitted' ORDER BY submitted_at DESC, id LIMIT 100`, { p: personId });

/** Answers as sealed: the array (decision P10), or the object of the three fixed questions sealed before it, read as the array. */
export function readAnswers(sealed: unknown): Answers {
  if (Array.isArray(sealed)) return PilotSelfFeedbackAnswers.parse(sealed);
  const old = (sealed ?? {}) as Record<string, unknown>;
  return PilotSelfFeedbackAnswers.parse(PILOT_SF_LEGACY_QUESTIONS.map((q) => ({ questionId: q.id, question: q.text, answer: old[q.key] })));
}

interface QuestionRow {
  id: string;
  text: string;
  position: number;
  version: number;
}
const QUESTION_COLUMNS = 'id, text, position, version';

/** The active questions of one set (`departmentId` null is the company's), in order. */
export const questionRowsOf = (ctx: WsContext, departmentId: string | null): Promise<QuestionRow[]> =>
  wsAll<QuestionRow>(ctx, `SELECT ${QUESTION_COLUMNS} FROM ${QUESTION_TABLE} WHERE department_id IS :d AND archived = 0 ORDER BY position, id`, { d: departmentId });

/** Rows as the contract's questions: `position` is the place in the set, from 1 (the stored one only orders). */
export const asQuestions = (rows: readonly QuestionRow[]): PilotSfQuestion[] => rows.map((r, i) => ({ id: r.id, text: r.text, position: i + 1, version: r.version }));

/** The questions a person answers: their department's own set if it has an active question, else the company's. */
export async function questionsOf(ctx: WsContext, personId: string): Promise<PilotSfQuestionRef[]> {
  const dept = await wsFirst<{ department_id: string | null }>(ctx, 'SELECT department_id FROM person WHERE id = :p', { p: personId });
  const own = dept?.department_id == null ? [] : await questionRowsOf(ctx, dept.department_id);
  const set = own.length > 0 ? own : await questionRowsOf(ctx, null);
  return set.map((q) => ({ id: q.id, text: q.text }));
}

/** Whether the signed-in person is `personId`'s direct manager today (the reporting line, not the chain above it). */
export async function isDirectManagerOf(ctx: WsContext, personId: string): Promise<boolean> {
  return (await managerOf(ctx, personId)) === ctx.actor.personId;
}

/** True when any of these carry written content: answers, a request's note or a manager's reply. */
export const hasWritten = (items: readonly PilotSelfFeedback[]): boolean => items.some((i) => i.answers !== null || i.requestNote !== null || i.reply !== null);

/** Rows as the contract's `PilotSelfFeedback`: names beside the ids, and the sealed texts opened. */
export async function present(ctx: WsContext, rows: readonly SelfFeedbackRow[]): Promise<PilotSelfFeedback[]> {
  if (rows.length === 0) return [];
  const people = await peopleByIds(
    ctx,
    rows.flatMap((r) => [r.person_id, r.requested_by, r.replied_by].filter((id): id is string => id !== null)),
  );
  const ref = (id: string) => {
    const found = people.get(id);
    if (found === undefined) throw new Error('self feedback: a person on a row is missing');
    return { id: found.id, displayName: found.displayName };
  };
  const out: PilotSelfFeedback[] = [];
  for (const r of rows) {
    const note = await openOrNull(ctx, r.request_note_ct, noteAt(r.id));
    const answers = r.answers_ct === null ? null : readAnswers(await openJson(ctx, r.answers_ct, answersAt(r.id)));
    const reply =
      r.reply_ct === null || r.replied_by === null || r.replied_at === null
        ? null
        : { comment: await open(ctx, r.reply_ct, replyAt(r.id)), by: ref(r.replied_by), at: r.replied_at };
    out.push({
      id: r.id,
      person: ref(r.person_id),
      state: r.state,
      requestedBy: r.requested_by === null ? null : ref(r.requested_by),
      requestNote: note,
      requestedAt: r.requested_at,
      answers,
      submittedAt: r.submitted_at,
      reply,
      version: r.version,
    });
  }
  return out;
}
