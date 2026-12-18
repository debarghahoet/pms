// The read-only context shown beside a review: the person's goals and targets in the cycle's period, read from the goals
// and targets tables directly, and a summary of their released 360 feedback. Nothing here is written, and nothing here
// names a reviewer or quotes one: feedback is averages only, made as the feedback screens make their summary: the person's
// own answers about themselves are left out, and on an anonymous request a group of reviewers (peers, reports, …) counts
// only once it has WS_FEEDBACK_MIN_GROUP submitted responses.
import { type WsReviewContext, type WsReviewFeedbackContext, sharesOf, WS_FEEDBACK_MIN_GROUP, WsAnswer, WsQuestionSet } from '@pms/contracts/api';
import { z } from 'zod';
import { open, prepare, type Stmt, type WsContext, wsAll, type WsRow } from '../core/index.ts';
import { keyResultPart, ownProgress, type ProgressPart } from '../okr/progress.ts';

/** The most goals and targets shown, and the most 360 requests and answers read. */
const GOALS_SHOWN = 20;
const TARGETS_SHOWN = 20;
const REQUESTS_READ = 5;
const REVIEWERS_READ = 200;
/** The targets module's cap on an achievement percentage. */
const ACHIEVEMENT_CAP = 999;

/** A statement for the person's objectives with their key results, newest weight first. */
export function goalsStmt(ctx: WsContext, personId: string, from: string, to: string): Stmt {
  return prepare(
    ctx.db,
    `SELECT o.id, o.title, o.status, o.weight, k.id AS kr_id, k.metric, k.start_value, k.target_value, k.current_value, k.weight AS kr_weight
       FROM ws_objective o LEFT JOIN ws_key_result k ON k.objective_id = o.id AND k.state = 'active'
      WHERE o.owner_person_id = :person AND o.state IN ('active','closed') AND o.period_from <= :to AND o.period_to >= :from
      ORDER BY o.weight DESC, o.title, o.id, k.ordinal, k.id LIMIT 400`,
    { person: personId, from, to },
  );
}

/**
 * The goals beside a review, each with its progress. `progress` holds the figures the goals module works out for the goals' quarters (a goal's key
 * results and its targets, or the goals aligned to it when it has neither): a goal in it is that figure, as the Goals page, Home and My team have it.
 * A goal not in it is read from its own key results by the same formula (`ownProgress`).
 */
export function goalsOf(rows: readonly WsRow[], progress: ReadonlyMap<string, number> = new Map()): WsReviewContext['goals'] {
  interface Acc {
    id: string;
    title: string;
    status: 'on_track' | 'at_risk' | 'off_track';
    weight: number;
    parts: ProgressPart[];
    count: number;
  }
  const byId = new Map<string, Acc>();
  for (const row of rows) {
    const id = String(row.id);
    let acc = byId.get(id);
    if (acc === undefined) {
      if (byId.size >= GOALS_SHOWN) continue;
      acc = { id, title: String(row.title), status: row.status as Acc['status'], weight: Number(row.weight), parts: [], count: 0 };
      byId.set(id, acc);
    }
    if (row.kr_id === null || row.kr_id === undefined) continue;
    acc.parts.push(keyResultPart({ metric: String(row.metric ?? 'number'), start: Number(row.start_value), target: Number(row.target_value), current: Number(row.current_value), weight: Number(row.kr_weight) }));
    acc.count += 1;
  }
  const objectives = [...byId.values()].map((acc) => ({
    id: acc.id,
    title: acc.title,
    status: acc.status,
    progress: Math.round(progress.get(acc.id) ?? ownProgress(acc.parts) ?? 0),
    weight: acc.weight,
    keyResultCount: acc.count,
  }));
  const weighted = objectives.reduce((sum, o) => sum + o.weight, 0);
  const average =
    objectives.length === 0
      ? null
      : Math.round(weighted > 0 ? objectives.reduce((sum, o) => sum + o.progress * o.weight, 0) / weighted : objectives.reduce((sum, o) => sum + o.progress, 0) / objectives.length);
  // A goal's weight is its share of its own quarter (a quarter's weights add to 100). A half-year review lists the goals of two quarters, so their weights add to
  // more than 100 and each would read "100% of goals"; then each shows its share of the whole, the very weight the average above gives it.
  // The shares shown together add to exactly 100 (largest remainder), never 101 from rounding each on its own.
  const shares = weighted > 100 ? sharesOf(objectives.map((o) => o.weight)) : null;
  return { objectives: objectives.map((o, index) => ({ ...o, weight: shares === null ? o.weight : (shares[index] ?? 0) })), averageProgress: average };
}

/** A statement for the person's active targets in the period, with the figures their entries add up to. */
export function targetsStmt(ctx: WsContext, personId: string, from: string, to: string): Stmt {
  return prepare(
    ctx.db,
    `SELECT t.id, t.metric_name, t.period_label, t.unit, t.direction, t.aggregation, t.target_value,
            (SELECT COUNT(*) FROM ws_target_entry e WHERE e.target_id = t.id) AS entries,
            (SELECT COALESCE(SUM(e.value), 0) FROM ws_target_entry e WHERE e.target_id = t.id) AS total,
            (SELECT e.value FROM ws_target_entry e WHERE e.target_id = t.id ORDER BY e.entry_on DESC LIMIT 1) AS latest
       FROM ws_target t
      WHERE t.subject_person_id = :person AND t.state = 'active' AND t.period_from <= :to AND t.period_to >= :from
      ORDER BY t.period_from DESC, t.metric_name, t.id LIMIT ${TARGETS_SHOWN}`,
    { person: personId, from, to },
  );
}

export function targetsOf(rows: readonly WsRow[]): WsReviewContext['targets'] {
  return rows.map((row) => {
    const entries = Number(row.entries);
    const total = Number(row.total);
    const target = Number(row.target_value);
    const aggregation = String(row.aggregation);
    const actual = entries === 0 ? null : aggregation === 'sum' ? total : aggregation === 'latest' ? Number(row.latest) : Math.round(total / entries);
    // the same rule as the targets screens: actual against target, inverted when lower is better, at most 999
    // (a target of zero, which the targets contract never writes, would divide by zero and fail the page: it counts as met)
    const percent =
      actual === null
        ? 0
        : row.direction === 'higher'
          ? target <= 0
            ? 100
            : (actual * 100) / target
          : actual <= 0
            ? ACHIEVEMENT_CAP
            : (target * 100) / actual;
    return {
      id: String(row.id),
      metricName: String(row.metric_name),
      periodLabel: String(row.period_label),
      unit: row.unit as 'number' | 'currency' | 'percent',
      targetValue: target,
      actualValue: actual,
      achievementPercent: Math.max(0, Math.min(ACHIEVEMENT_CAP, Math.round(percent))),
    };
  });
}

// --- the released 360 summary ---------------------------------------------------------------------------------------------

/** A statement for the person's released requests since the period began, newest first. */
export function feedbackStmt(ctx: WsContext, personId: string, from: string): Stmt {
  return prepare(
    ctx.db,
    `SELECT id, anonymity, questions_json FROM ws_feedback_request
      WHERE subject_person_id = :person AND state = 'released' AND released_at >= :from
      ORDER BY released_at DESC, id LIMIT ${REQUESTS_READ}`,
    { person: personId, from },
  );
}

const StoredAnswers = z.union([z.array(WsAnswer), z.strictObject({ answers: z.array(WsAnswer) })]);

/**
 * The summary of released requests: averages of the rating answers, overall and by question. A response that cannot be
 * opened or read is left out rather than failing the page. Null when nothing can be said.
 */
export async function feedbackOf(ctx: WsContext, requests: readonly WsRow[]): Promise<WsReviewFeedbackContext | null> {
  if (requests.length === 0) return null;
  const reviewers = await wsAll<{ id: string; request_id: string; relationship: string; answers_ct: string }>(
    ctx,
    `SELECT id, request_id, relationship, answers_ct FROM ws_feedback_reviewer
      WHERE state = 'submitted' AND answers_ct IS NOT NULL AND request_id IN (SELECT value FROM json_each(:ids))
      ORDER BY request_id, id LIMIT ${REVIEWERS_READ}`,
    { ids: JSON.stringify(requests.map((request) => String(request.id))) },
  );
  const perQuestion = new Map<string, { sum: number; count: number }>();
  let sum = 0;
  let count = 0;
  let responses = 0;
  let counted = 0;
  for (const request of requests) {
    const sent = reviewers.filter((reviewer) => reviewer.request_id === String(request.id) && reviewer.relationship !== 'self');
    // an anonymous request's group with too few answers is left out, so no single answer can be told
    const mine = sent.filter((reviewer) => request.anonymity !== 'anonymous' || sent.filter((other) => other.relationship === reviewer.relationship).length >= WS_FEEDBACK_MIN_GROUP);
    if (mine.length === 0) continue;
    counted += 1;
    const questions = WsQuestionSet.safeParse(safeJson(String(request.questions_json)));
    const texts = new Map((questions.success ? questions.data : []).filter((q) => q.kind === 'rating').map((q) => [q.id, q.text]));
    for (const reviewer of mine) {
      let answers: z.infer<typeof WsAnswer>[];
      try {
        const parsed = StoredAnswers.safeParse(safeJson(await open(ctx, reviewer.answers_ct, { table: 'ws_feedback_reviewer', column: 'answers_ct', rowId: reviewer.id })));
        if (!parsed.success) continue;
        answers = Array.isArray(parsed.data) ? parsed.data : parsed.data.answers;
      } catch {
        continue;
      }
      responses += 1;
      for (const answer of answers) {
        const text = texts.get(answer.questionId);
        if (text === undefined || answer.rating === null) continue;
        sum += answer.rating;
        count += 1;
        const entry = perQuestion.get(text) ?? { sum: 0, count: 0 };
        entry.sum += answer.rating;
        entry.count += 1;
        perQuestion.set(text, entry);
      }
    }
  }
  if (counted === 0 || responses === 0) return null;
  return {
    requests: counted,
    responses,
    averageRating: count === 0 ? null : Math.round((sum * 1000) / count),
    byQuestion: [...perQuestion].slice(0, 20).map(([text, e]) => ({ text, average: Math.round((e.sum * 1000) / e.count) })),
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
