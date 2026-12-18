// "How do you think you performed?": the four labels of the pilot's scale as one choice. The words are PILOT_LEVELS' (decision P2); no
// number is shown or sent as text.
import { PILOT_LEVELS } from '@pms/contracts/api';
import { Radio, RadioGroup } from '@pms/ui';
import type { ReactNode } from 'react';

export interface LevelFieldProps {
  label: string;
  /** The chosen level, as its number in text; empty while none is chosen. */
  value: string;
  onChange: (level: string) => void;
  errorMessage?: string | undefined;
}

export function LevelField({ label, value, onChange, errorMessage }: LevelFieldProps): ReactNode {
  return (
    <RadioGroup label={label} value={value} onChange={onChange} isRequired {...(errorMessage === undefined ? {} : { errorMessage })}>
      {PILOT_LEVELS.map((entry) => (
        <Radio key={entry.level} value={String(entry.level)}>
          {entry.label}
        </Radio>
      ))}
    </RadioGroup>
  );
}
