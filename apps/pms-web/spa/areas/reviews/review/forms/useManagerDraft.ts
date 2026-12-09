// The manager's draft: the comments, the proposed grade and potential, and the promotion recommendation with its reason, as
// the body the API takes. One hook, so the fields and the checks read the same values.
import type { WsReviewDetail, WsReviewPotential } from '@pms/contracts/api';
import { useMemo, useState } from 'react';
import { checkManager } from './managerChecks.ts';
import type { FieldError } from './selfChecks.ts';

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
  return {
    scale: detail.cycle.gradeScale,
    values: { comments, grade, potential, promote, note },
    draft,
    set: { comments: setComments, grade: setGrade, potential: setPotential, promote: setPromote, note: setNote },
    check: (): FieldError[] => checkManager({ comments, grade, potential, promote, note }),
  };
}
