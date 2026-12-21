// What a refused write says. The people module names its reasons in the error's `details.refusal` (or, for a guard in
// a batch, `details.guard`), so a form or a line of a file can say why in plain words instead of a code.
import { ApiError } from '../../apiClient.ts';
import { writeMessage } from '../../shared/write.ts';
import { PEOPLE, refusalText } from './copy.ts';

/** The reason the API gave, when it gave one: `email_in_use`, `last_admin`, and so on. */
export function refusalOf(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.kind !== 'rejected') return null;
  const details: unknown = error.details;
  if (details === null || typeof details !== 'object') return null;
  const { refusal, guard } = details as { refusal?: unknown; guard?: unknown };
  if (typeof refusal === 'string') return refusal;
  return typeof guard === 'string' ? guard : null;
}

/**
 * The sentence for a failed write: the reason in words when the people module gave one, otherwise the shared wording
 * (`writeMessage`), which is null for what the shell already says (no answer, a pause, read-only).
 */
export function refusalMessage(error: unknown, fallback: string = PEOPLE.actions.failed): string | null {
  const reason = refusalOf(error);
  const words = reason === null ? null : refusalText(reason);
  return words ?? writeMessage(error, fallback);
}

/** The reason a refused write names in `details.reason` (the self feedback questions' refusals), or null. */
function reasonOf(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.kind !== 'rejected') return null;
  const details: unknown = error.details;
  if (details === null || typeof details !== 'object') return null;
  const { reason } = details as { reason?: unknown };
  return typeof reason === 'string' ? reason : null;
}

/** The sentence for a failed write on the self feedback questions: the reason in words when it is one the screen knows, else the shared wording. */
export function sfqMessage(error: unknown): string | null {
  const reason = reasonOf(error);
  return (reason === null ? undefined : PEOPLE.departments.sfq.refusals[reason]) ?? writeMessage(error);
}
