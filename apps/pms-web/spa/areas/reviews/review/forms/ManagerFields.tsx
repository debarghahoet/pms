// The manager's assessment fields: the written assessment, the proposed grade and potential, and the promotion
// recommendation with its reason. Presentational: the values and what a change does come from the form's draft.
import { WS_REVIEW_LIMITS, type WsGrade } from '@pms/contracts/api';
import { Checkbox, TextArea } from '@pms/ui';
import type { ReactNode } from 'react';
import { fieldError, GradeChoice, PotentialChoice, requiredHelp } from '../../components/fields.tsx';
import { REVIEWS } from '../../copy.ts';
import { charLength } from '../../model.ts';
import { MANAGER_IDS, type ManagerValues } from './managerChecks.ts';
import type { useManagerDraft } from './useManagerDraft.ts';

const M = REVIEWS.review.manager;

export interface ManagerFieldsProps {
  scale: readonly WsGrade[];
  values: ManagerValues;
  set: ReturnType<typeof useManagerDraft>['set'];
  errorOf: (fieldId: string) => string | undefined;
}

export function ManagerFields({ scale, values, set, errorOf }: ManagerFieldsProps): ReactNode {
  return (
    <>
      <TextArea
        id={MANAGER_IDS.comments}
        label={M.comments}
        description={`${requiredHelp(M.commentsHelp)} ${REVIEWS.charCount(charLength(values.comments), WS_REVIEW_LIMITS.comments)}`}
        value={values.comments}
        onChange={set.comments}
        isRequired
        {...fieldError(errorOf(MANAGER_IDS.comments))}
      />
      <GradeChoice id={MANAGER_IDS.grade} label={M.grade} scale={scale} value={values.grade} onChange={set.grade} errorMessage={errorOf(MANAGER_IDS.grade)} />
      <PotentialChoice id={MANAGER_IDS.potential} label={M.potential} description={M.potentialHelp} value={values.potential} onChange={set.potential} errorMessage={errorOf(MANAGER_IDS.potential)} />
      <Checkbox label={M.promotion} description={M.promotionHelp} isSelected={values.promote} onChange={set.promote} />
      <TextArea
        id={MANAGER_IDS.note}
        label={M.promotionNote}
        description={`${M.promotionNoteHelp} ${REVIEWS.charCount(charLength(values.note), WS_REVIEW_LIMITS.note)}`}
        value={values.note}
        onChange={set.note}
        {...fieldError(errorOf(MANAGER_IDS.note))}
      />
    </>
  );
}
