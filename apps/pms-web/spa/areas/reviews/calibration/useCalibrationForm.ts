// The state of the calibration drawer's form: the grade, potential and note being set for one review. Each starts from what
// the review already has (the final grade, else the grade the manager proposed), checks itself when the person presses Save,
// and takes what the API refuses as the field's own message. One hook, so the drawer's footer button and its fields share it.
import { WS_REVIEW_LIMITS, type WsReviewDetail, type WsReviewPotential } from '@pms/contracts/api';
import { useState } from 'react';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { REVIEWS } from '../copy.ts';
import { charLength } from '../model.ts';
import { useCalibrate } from '../mutations.ts';

const D = REVIEWS.calibration.drawer;

export interface CalibrationErrors {
  grade?: string | undefined;
  potential?: string | undefined;
  note?: string | undefined;
}

export function useCalibrationForm(reviewId: string | undefined, detail: WsReviewDetail | undefined, onSaved: () => void) {
  const [grade, setGrade] = useState<string | null>(null);
  const [potential, setPotential] = useState<WsReviewPotential | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [checked, setChecked] = useState<CalibrationErrors>({});

  const finalGrade = grade ?? detail?.finalGrade ?? detail?.proposedGrade ?? null;
  const finalPotential = potential ?? detail?.finalPotential ?? detail?.proposedPotential ?? null;
  const noteText = note ?? detail?.calibrationNote ?? '';

  const save = useCalibrate(reviewId ?? '', () => {
    setGrade(null);
    setPotential(null);
    setNote(null);
    onSaved();
  });

  const submit = (): void => {
    const noteTooLong = charLength(noteText) > WS_REVIEW_LIMITS.note;
    setChecked({
      grade: finalGrade === null ? D.gradeRequired : undefined,
      potential: finalPotential === null ? D.potentialRequired : undefined,
      note: noteTooLong ? REVIEWS.review.tooLong(WS_REVIEW_LIMITS.note) : undefined,
    });
    if (finalGrade !== null && finalPotential !== null && !noteTooLong) save.mutate({ finalGrade, finalPotential, note: noteText });
  };

  const refused = invalidFields(save.error);
  const errors: CalibrationErrors = {
    grade: checked.grade ?? (refused.includes('finalGrade') ? D.gradeRequired : undefined),
    potential: checked.potential,
    note: checked.note ?? (refused.includes('note') ? REVIEWS.review.tooLong(WS_REVIEW_LIMITS.note) : undefined),
  };
  const edit = <K extends keyof CalibrationErrors>(key: K, apply: () => void): void => {
    apply();
    setChecked((current) => ({ ...current, [key]: undefined }));
  };

  return {
    values: { grade: finalGrade, potential: finalPotential, note: noteText },
    errors,
    setGrade: (value: string) => edit('grade', () => setGrade(value)),
    setPotential: (value: WsReviewPotential | null) => edit('potential', () => setPotential(value)),
    setNote: (value: string) => edit('note', () => setNote(value)),
    submit,
    isPending: save.isPending,
    message: writeMessage(save.error),
  };
}
