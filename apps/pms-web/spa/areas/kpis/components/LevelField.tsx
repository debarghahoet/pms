// The four levels as one choice, in the labels of PILOT_LEVELS (Not started, Off track, On track, Beyond expectations): the manager's rating only, since the person gives no level. The number is never shown.
import { PILOT_LEVELS } from '@pms/contracts/api';
import { Radio, RadioGroup } from '@pms/ui';
import type { ReactNode } from 'react';

export interface LevelFieldProps {
  label: string;
  /** The chosen level, or null for none yet. */
  value: number | null;
  onChange: (level: number) => void;
  errorMessage?: string | undefined;
}

export function LevelField({ label, value, onChange, errorMessage }: LevelFieldProps): ReactNode {
  return (
    <RadioGroup label={label} value={value === null ? '' : String(value)} onChange={(next) => onChange(Number(next))} {...(errorMessage === undefined ? {} : { errorMessage })}>
      {PILOT_LEVELS.map((entry) => (
        <Radio key={entry.level} value={String(entry.level)}>
          {entry.label}
        </Radio>
      ))}
    </RadioGroup>
  );
}
