// What the manager's assessment checks before it sends: the comments written and within their limit, a grade and a potential
// chosen, and, when a promotion is recommended, why. Pure, so it is tested alone. The ids are the fields' own.
import { WS_REVIEW_LIMITS, type WsReviewPotential } from '@pms/contracts/api';
import { REVIEWS } from '../../copy.ts';
import { charLength } from '../../model.ts';
import type { FieldError } from './selfChecks.ts';

const M = REVIEWS.review.manager;

export const MANAGER_IDS = { comments: 'mgr-comments', grade: 'mgr-grade', potential: 'mgr-potential', note: 'mgr-note' } as const;

export interface ManagerValues {
  comments: string;
  grade: string | null;
  potential: WsReviewPotential | null;
  promote: boolean;
  note: string;
}

export function checkManager({ comments, grade, potential, promote, note }: ManagerValues): FieldError[] {
  const found: FieldError[] = [];
  if (comments.trim() === '') found.push({ fieldId: MANAGER_IDS.comments, message: M.commentsRequired });
  else if (charLength(comments) > WS_REVIEW_LIMITS.comments) found.push({ fieldId: MANAGER_IDS.comments, message: REVIEWS.review.tooLong(WS_REVIEW_LIMITS.comments) });
  if (grade === null) found.push({ fieldId: MANAGER_IDS.grade, message: M.gradeRequired });
  if (potential === null) found.push({ fieldId: MANAGER_IDS.potential, message: M.potentialRequired });
  if (promote && note.trim() === '') found.push({ fieldId: MANAGER_IDS.note, message: M.promotionNoteRequired });
  else if (promote && charLength(note) > WS_REVIEW_LIMITS.note) found.push({ fieldId: MANAGER_IDS.note, message: REVIEWS.review.tooLong(WS_REVIEW_LIMITS.note) });
  return found;
}
