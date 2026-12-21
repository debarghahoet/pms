// The four levels as one choice, in the labels of PILOT_LEVELS (Not started, Off track, On track, Beyond expectations): the manager's rating only, since the person gives no level. A row of colour-coded status chips, never radio buttons (ui-standards). The number is never shown.
import { StatusChoice } from '@pms/ui';
import type { ReactNode } from 'react';
import { ratingOptions } from '../../../shared/status/RatingChip.tsx';

export interface LevelFieldProps {
  label: string;
  /** The chosen level, or null for none yet. */
  value: number | null;
  onChange: (level: number) => void;
  errorMessage?: string | undefined;
}

export function LevelField({ label, value, onChange, errorMessage }: LevelFieldProps): ReactNode {
  return (
    <StatusChoice label={label} options={ratingOptions} value={value === null ? null : String(value)} onChange={(next) => onChange(Number(next))} {...(errorMessage === undefined ? {} : { errorMessage })} />
  );
}
