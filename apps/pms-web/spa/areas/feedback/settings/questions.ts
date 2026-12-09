// The default questions being edited, as pure functions: a key for each row, a fresh id, and what is wrong.
import type { WsQuestion } from '@pms/contracts/api';
import type { FormError } from '@pms/ui';
import { QUESTION_MAX } from '../common/limits.ts';
import { FEEDBACK } from '../copy.ts';

export interface Row extends WsQuestion {
  /** A stable key for the row while it is edited; the question's id once saved. */
  key: string;
}

/** A question id the API takes: a letter, then letters, digits and underscores, not one already in use. */
export function freshId(rows: readonly Row[]): string {
  let n = rows.length + 1;
  while (rows.some((row) => row.id === `question_${String(n)}`)) n += 1;
  return `question_${String(n)}`;
}

/** A row's field id: the form's error summary links to it. */
export const fieldId = (key: string): string => `setting-${key}`;

export function problemsOf(rows: readonly Row[]): FormError[] {
  const found: FormError[] = [];
  for (const row of rows) {
    const text = row.text.trim();
    if (text === '') found.push({ fieldId: fieldId(row.key), message: FEEDBACK.settings.textRequired });
    else if (text.length > QUESTION_MAX) found.push({ fieldId: fieldId(row.key), message: FEEDBACK.settings.textTooLong });
  }
  return found;
}
