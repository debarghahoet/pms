// A meeting's day and optional start time: the two fields the schedule and move dialogs share, with the same help and the
// same words for a mistake. The dialog owns the values and the checks (model.ts's isDayFrom and parseTime).
import { DateInput, TextField } from '@pms/ui';
import type { ReactNode } from 'react';
import { ONE_ON_ONES } from '../copy.ts';
import styles from './components.module.css';

export interface WhenFieldsProps {
  dateLabel: string;
  date: string;
  time: string;
  /** The earliest day that can be chosen: today. */
  min: string;
  onDateChange: (date: string) => void;
  onTimeChange: (time: string) => void;
  dateError?: string | undefined;
  timeError?: string | undefined;
}

export function WhenFields({ dateLabel, date, time, min, onDateChange, onTimeChange, dateError, timeError }: WhenFieldsProps): ReactNode {
  const words = ONE_ON_ONES.schedule_dialog;
  return (
    <div className={styles.pair}>
      <DateInput
        label={dateLabel}
        value={date}
        onChange={onDateChange}
        min={min}
        description={words.dateHelp}
        isRequired
        {...(dateError === undefined ? {} : { errorMessage: dateError })}
      />
      <TextField
        label={words.time}
        description={words.timeHelp}
        value={time}
        onChange={onTimeChange}
        {...(timeError === undefined ? {} : { errorMessage: timeError })}
      />
    </div>
  );
}
