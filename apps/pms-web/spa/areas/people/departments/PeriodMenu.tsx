// A department's default KPI period (pilot, decision P9): the period its people's new KPIs start with, set by an admin in the departments table.
// A menu in the row, not a labelled select: a label would make the row two lines high. Its words are the period; its name says whose.
import { PILOT_PERIOD, type PilotPeriod } from '@pms/contracts/api';
import { Menu } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';

export interface PeriodMenuProps {
  departmentName: string;
  /** The department's period; undefined while the read is on its way. */
  period: PilotPeriod | undefined;
  onChange: (period: PilotPeriod) => void;
  viewOnly: boolean;
}

export function PeriodMenu({ departmentName, period, onChange, viewOnly }: PeriodMenuProps): ReactNode {
  const words = PEOPLE.departments.period;
  if (period === undefined) return <span>{PEOPLE.noValue}</span>;
  const label = words.of[period];
  return (
    <Menu
      label={label}
      accessibleName={`${label}: ${words.menuFor(departmentName)}`}
      variant="quiet"
      size="sm"
      items={PILOT_PERIOD.map((id) => ({ id, label: words.of[id], ...(viewOnly ? { disabledReason: words.viewOnly } : {}) }))}
      onAction={(id) => {
        const next = PILOT_PERIOD.find((candidate) => candidate === id);
        if (next !== undefined && next !== period) onChange(next);
      }}
    />
  );
}
