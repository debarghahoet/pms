// The amend's reason: one of three choices and a note (BR-32), asked for last, after the answers.
import type { FormError } from '@pms/ui';
import { Radio, RadioGroup, TextField } from '@pms/ui';
import type { ReactNode } from 'react';
import { stepFields } from '../../_kit/StepBody.tsx';
import { AMEND, EDITOR } from '../copy.ts';
import { errorProps } from '../form.ts';
import { type AmendReason, type AmendReasonValue, FIELD_IDS, REASON_NOTE_MAX } from '../model.ts';

const REASONS: readonly AmendReason[] = ['correction', 'added_detail', 'other'];

export interface ReasonFieldsProps {
  reason: AmendReasonValue;
  onChange: (patch: Partial<AmendReasonValue>) => void;
  errors: readonly FormError[];
}

export function ReasonFields({ reason, onChange, errors }: ReasonFieldsProps): ReactNode {
  return stepFields(
    <>
      <RadioGroup
        id={FIELD_IDS.reason}
        label={AMEND.reasonLabel}
        layout="stacked"
        value={reason.code}
        onChange={(code) => onChange({ code: code as AmendReason })}
        {...errorProps(errors, FIELD_IDS.reason)}
      >
        {REASONS.map((code) => (
          <Radio key={code} value={code}>
            {AMEND.reasons[code]}
          </Radio>
        ))}
      </RadioGroup>
      <TextField
        id={FIELD_IDS.reasonNote}
        label={AMEND.noteLabel}
        description={EDITOR.count([...reason.note].length, REASON_NOTE_MAX)}
        value={reason.note}
        onChange={(note) => onChange({ note })}
        {...errorProps(errors, FIELD_IDS.reasonNote)}
      />
    </>,
  );
}
