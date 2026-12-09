// The manager's assessment fields, one component for each part of the stepped form: the written assessment, the proposed grade, the
// proposed potential, and the promotion recommendation with its reason. Presentational: the values and what a change does come from the form's draft.
import { WS_REVIEW_LIMITS, type WsGrade } from '@pms/contracts/api';
import { Checkbox, TextArea } from '@pms/ui';
import type { ReactNode } from 'react';
import { fieldError, GradeChoice, PotentialChoice, requiredHelp } from '../../components/fields.tsx';
import { REVIEWS } from '../../copy.ts';
import { charLength } from '../../model.ts';
import { MANAGER_IDS, type ManagerValues } from './managerChecks.ts';
import type { useManagerDraft } from './useManagerDraft.ts';

const M = REVIEWS.review.manager;

export interface ManagerFieldProps {
  values: ManagerValues;
  set: ReturnType<typeof useManagerDraft>['set'];
  /** What the field is told, or undefined. */
  error: string | undefined;
}

/** The written assessment. */
export function ManagerComments({ values, set, error }: ManagerFieldProps): ReactNode {
  return (
    <TextArea
      id={MANAGER_IDS.comments}
      label={M.comments}
      description={`${requiredHelp(M.commentsHelp)} ${REVIEWS.charCount(charLength(values.comments), WS_REVIEW_LIMITS.comments)}`}
      value={values.comments}
      onChange={set.comments}
      isRequired
      {...fieldError(error)}
    />
  );
}

/** The proposed grade. */
export function ManagerGrade({ scale, values, set, error }: ManagerFieldProps & { scale: readonly WsGrade[] }): ReactNode {
  return <GradeChoice id={MANAGER_IDS.grade} label={M.grade} scale={scale} value={values.grade} onChange={set.grade} errorMessage={error} />;
}

/** The proposed potential. */
export function ManagerPotential({ values, set, error }: ManagerFieldProps): ReactNode {
  return <PotentialChoice id={MANAGER_IDS.potential} label={M.potential} description={M.potentialHelp} value={values.potential} onChange={set.potential} errorMessage={error} />;
}

/** The promotion recommendation with its reason. */
export function ManagerPromotion({ values, set, error }: ManagerFieldProps): ReactNode {
  return (
    <>
      <Checkbox label={M.promotion} description={M.promotionHelp} isSelected={values.promote} onChange={set.promote} />
      <TextArea
        id={MANAGER_IDS.note}
        label={M.promotionNote}
        description={`${M.promotionNoteHelp} ${REVIEWS.charCount(charLength(values.note), WS_REVIEW_LIMITS.note)}`}
        value={values.note}
        onChange={set.note}
        {...fieldError(error)}
      />
    </>
  );
}
