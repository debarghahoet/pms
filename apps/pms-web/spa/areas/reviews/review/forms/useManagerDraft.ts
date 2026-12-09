// The manager's draft: the comments, the proposed grade and potential, and the promotion recommendation with its reason, as
// the body the API takes. One hook, so the fields, the progress strip and the checks read the same values.
import type { WsReviewDetail, WsReviewPotential } from '@pms/contracts/api';
import { useMemo, useState } from 'react';
import { REVIEWS } from '../../copy.ts';
import { checkManager, MANAGER_IDS } from './managerChecks.ts';
import type { FieldError } from './selfChecks.ts';

const M = REVIEWS.review.manager;

export function useManagerDraft(detail: WsReviewDetail) {
  const [comments, setComments] = useState(detail.assessment?.comments ?? '');
  const [grade, setGrade] = useState<string | null>(detail.proposedGrade);
  const [potential, setPotential] = useState<WsReviewPotential | null>(detail.proposedPotential);
  const [promote, setPromote] = useState(detail.promotion?.recommended ?? false);
  const [note, setNote] = useState(detail.promotion?.note ?? '');

  const draft = useMemo(
    () => ({ comments, proposedGrade: grade, proposedPotential: potential, promotionRecommended: promote, promotionNote: promote ? note : '' }),
    [comments, grade, potential, promote, note],
  );
  const progress = [
    { id: MANAGER_IDS.comments, label: M.comments, done: comments.trim() !== '' },
    { id: MANAGER_IDS.grade, label: M.grade, done: grade !== null },
    { id: MANAGER_IDS.potential, label: M.potential, done: potential !== null },
    ...(promote ? [{ id: MANAGER_IDS.note, label: M.promotionNote, done: note.trim() !== '' }] : []),
  ];

  return {
    scale: detail.cycle.gradeScale,
    values: { comments, grade, potential, promote, note },
    draft,
    progress,
    set: { comments: setComments, grade: setGrade, potential: setPotential, promote: setPromote, note: setNote },
    check: (): FieldError[] => checkManager({ comments, grade, potential, promote, note }),
  };
}
