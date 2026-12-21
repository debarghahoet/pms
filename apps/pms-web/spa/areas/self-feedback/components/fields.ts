import type { PilotSfQuestionRef } from '@pms/contracts/api';
import { announce } from '@pms/ui';

/** `errorMessage` for a kit field, only when there is one (the kit's props take no explicit undefined). */
export const fieldError = (message: string | undefined): { errorMessage: string } | Record<never, never> => (message === undefined ? {} : { errorMessage: message });

/** After a send that found problems: say them, politely; each is also beside its own field. */
export function announceProblems(messages: readonly (string | undefined)[]): void {
  const found = messages.filter((message): message is string => message !== undefined);
  if (found.length > 0) announce(found.join(' '));
}

/**
 * What was typed, moved to the questions that replace the ones it was typed for: a question keeps its answer by id, and a new one
 * (an admin's switch to a department's own set copies the company's questions with new ids) takes the answer given to the question
 * that read the same. Each old answer is used once.
 */
export function carryAnswers(answers: Record<string, string>, before: readonly PilotSfQuestionRef[], after: readonly PilotSfQuestionRef[]): Record<string, string> {
  const next: Record<string, string> = {};
  const taken = new Set<string>();
  for (const q of after) {
    if (answers[q.id] !== undefined) {
      next[q.id] = answers[q.id] as string;
      taken.add(q.id);
    }
  }
  for (const q of after) {
    if (next[q.id] !== undefined) continue;
    const old = before.find((b) => b.text === q.text && !taken.has(b.id) && answers[b.id] !== undefined);
    if (old === undefined) continue;
    next[q.id] = answers[old.id] as string;
    taken.add(old.id);
  }
  return next;
}
