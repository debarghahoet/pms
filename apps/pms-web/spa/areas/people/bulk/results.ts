import type { StatusTone } from '@pms/ui';
import { PEOPLE, refusalText } from '../copy.ts';
import { refusalOf } from '../errors.ts';
import type { CsvProblem } from './csv.ts';
import { rateLimited } from './pacing.ts';

/** Where one line of the file stands as the run goes. */
export type LineResult =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'working' }
  | { readonly kind: 'skipped' }
  | { readonly kind: 'added'; readonly manager: 'none' | 'left' | 'working' | 'set' | 'missing' | 'failed' }
  | { readonly kind: 'exists' }
  | { readonly kind: 'failed'; readonly reason: string };

export const RESULT_TONE: Readonly<Record<LineResult['kind'], StatusTone>> = {
  waiting: 'neutral',
  working: 'info',
  skipped: 'warning',
  added: 'positive',
  exists: 'info',
  failed: 'danger',
};

/** A problem the check found in a line, in words. */
export function problemText(problem: CsvProblem): string {
  const words = PEOPLE.bulk.problems;
  return problem.kind === 'department' ? words.department(problem.name) : words[problem.kind];
}

/** Why a line was not added, in words: the people module's reason when it gave one. */
export function failureOf(error: unknown): string {
  if (rateLimited(error)) return PEOPLE.bulk.result.limited;
  const reason = refusalOf(error);
  return (reason === null ? null : refusalText(reason)) ?? PEOPLE.actions.failed;
}
