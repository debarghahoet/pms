// The editable part of the calibration drawer: the final grade, the final potential and the note. Presentational: the
// values and what to do with a change come from the drawer's form hook.
import type { WsGrade, WsReviewPotential } from '@pms/contracts/api';
import { TextArea } from '@pms/ui';
import type { ReactNode } from 'react';
import { DrawerSection, fieldError, GradeChoice, PotentialChoice, WriteError } from '../components/fields.tsx';
import { REVIEWS } from '../copy.ts';
import type { CalibrationErrors } from './useCalibrationForm.ts';

const D = REVIEWS.calibration.drawer;

export interface CalibrateFieldsProps {
  scale: readonly WsGrade[];
  values: { grade: string | null; potential: WsReviewPotential | null; note: string };
  errors: CalibrationErrors;
  onGrade: (grade: string) => void;
  onPotential: (potential: WsReviewPotential | null) => void;
  onNote: (note: string) => void;
  /** A refusal that names no field. */
  message: string | null;
}

export function CalibrateFields({ scale, values, errors, onGrade, onPotential, onNote, message }: CalibrateFieldsProps): ReactNode {
  return (
    <DrawerSection title={D.form}>
      <GradeChoice label={D.finalGrade} scale={scale} value={values.grade} onChange={onGrade} errorMessage={errors.grade} />
      <PotentialChoice label={D.finalPotential} value={values.potential} onChange={onPotential} errorMessage={errors.potential} />
      <TextArea label={D.note} description={D.noteHelp} value={values.note} onChange={onNote} {...fieldError(errors.note)} />
      <WriteError message={message} />
    </DrawerSection>
  );
}
