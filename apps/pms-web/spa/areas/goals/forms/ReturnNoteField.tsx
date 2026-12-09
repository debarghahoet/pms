// The note a goal is returned with: required, with its help and its limit. One field for both places a goal is returned
// (the approvals list's dialog and the goal drawer's form).
import { TextArea } from '@pms/ui';
import type { ReactNode } from 'react';
import { GOALS } from '../copy.ts';

export function ReturnNoteField({ value, onChange, error }: { value: string; onChange: (value: string) => void; error: string | undefined }): ReactNode {
  return (
    <TextArea
      label={GOALS.approvals.returnNote}
      description={GOALS.approvals.returnNoteHelp}
      value={value}
      onChange={onChange}
      isRequired
      autoFocus
      {...(error === undefined ? {} : { errorMessage: error })}
    />
  );
}
