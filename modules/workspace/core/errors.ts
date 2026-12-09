// The workspace's errors are the app's (AppError, 08 §7.2). The rule for which one:
// - NOT_FOUND when the caller has no basis to know the thing exists (not theirs, not their report's, not an admin),
//   and when it really does not exist: the two must look the same, so an id can't be probed;
// - FORBIDDEN when they may see it but not do this to it;
// - VALIDATION_FAILED, naming the fields, when the request itself is wrong;
// - CONFLICT_STATE when the thing is in a state that doesn't allow the action.
// `reason` goes to the log only, never to the client: a short snake_case identifier, never data.
import { AppError } from '@pms/platform/errors';

export const notFound = (reason: string): AppError => new AppError('NOT_FOUND', { reason });
export const forbidden = (reason: string): AppError => new AppError('FORBIDDEN', { reason });
export const invalid = (fields: readonly string[], reason = 'ws_invalid'): AppError => new AppError('VALIDATION_FAILED', { details: { fields: [...fields] }, reason });
export const conflict = (reason: string): AppError => new AppError('CONFLICT_STATE', { reason });
