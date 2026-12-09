// The row under the tabs of the Team and Calibration screens: which review cycle, as a PeriodPicker (cycles are a series that
// grows, so they are never a row of chips), and at the start the one filter the screen has. The picker keeps its width whatever
// the number of cycles or the length of their names, and is there with one cycle (its arrows rest) so the row never changes.
import type { WsReviewCycleBrief } from '@pms/contracts/api';
import { cx, PeriodPicker, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { REVIEWS } from '../copy.ts';
import styles from './cycleToolbar.module.css';

export interface CycleToolbarProps {
  /** Names the row. */
  label: string;
  cycles: readonly Pick<WsReviewCycleBrief, 'id' | 'name' | 'periodFrom'>[];
  /** The cycle shown. */
  value: string;
  onChange: (id: string) => void;
  /** The screen's own filter, at the start. */
  start?: ReactNode;
}

export function CycleToolbar({ label, cycles, value, onChange, start }: CycleToolbarProps): ReactNode {
  const ordered = [...cycles].sort((a, b) => a.periodFrom.localeCompare(b.periodFrom) || a.id.localeCompare(b.id));
  return (
    <Toolbar
      className={cx(styles.row)}
      aria-label={label}
      {...(start === undefined ? {} : { start })}
      end={
        <PeriodPicker
          aria-label={REVIEWS.cyclePicker.label}
          value={value}
          onChange={onChange}
          periods={ordered.map((cycle) => ({ key: cycle.id, label: cycle.name, year: cycle.periodFrom.slice(0, 4) }))}
          {...(ordered.length === 0 ? { valueLabel: '' } : {})}
          labels={REVIEWS.cyclePicker.words}
        />
      }
    />
  );
}
