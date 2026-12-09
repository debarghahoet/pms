// ws_setting: the grade scale and the default question sets, as JSON. Migration 0004 inserts the defaults, so a read
// always finds a row; a cycle or a request copies the value into its own `_json` column when it is created, so a
// later change never rewrites history.
import { WsGradeScale, WsQuestionSet } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import type { WsContext } from './context.ts';
import { prepare, type Stmt, wsFirst } from './db.ts';

export type WsSettingKey = 'grade_scale' | 'feedback_questions' | 'review_questions';

async function readSetting(ctx: WsContext, key: WsSettingKey): Promise<unknown> {
  const row = await wsFirst<{ value_json: string }>(ctx, 'SELECT value_json FROM ws_setting WHERE key = :key', { key });
  if (row === null) throw new AppError('INTERNAL', { reason: `ws_setting_missing:${key}` });
  return JSON.parse(row.value_json) as unknown;
}

/** The grade scale, best first. */
export async function gradeScale(ctx: WsContext): Promise<WsGradeScale> {
  return WsGradeScale.parse(await readSetting(ctx, 'grade_scale'));
}

/** The default question set for new 360 requests or new review cycles. */
export async function questionSet(ctx: WsContext, key: 'feedback_questions' | 'review_questions'): Promise<WsQuestionSet> {
  return WsQuestionSet.parse(await readSetting(ctx, key));
}

/** A statement that replaces a setting, for `wsWrite`. The caller has checked the value against its schema. */
export function settingStmt(ctx: WsContext, key: WsSettingKey, value: WsGradeScale | WsQuestionSet): Stmt {
  return prepare(
    ctx.db,
    `INSERT INTO ws_setting (key, value_json, updated_by_person_id, updated_at) VALUES (:key, :value, :by, :at)
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by_person_id = excluded.updated_by_person_id, updated_at = excluded.updated_at`,
    { key, value: JSON.stringify(value), by: ctx.actor.personId, at: ctx.now },
  );
}
