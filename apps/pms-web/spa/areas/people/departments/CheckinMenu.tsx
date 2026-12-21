// A department's default check-in cadence (pilot, P12): how often its people write a check-in on a new KPI, set by an admin beside the period.
// The same menu as the period's (./PeriodMenu.tsx): a menu in the row, not a labelled select, so the row stays one line high.
import { PILOT_CHECKIN, type PilotCheckin } from '@pms/contracts/api';
import { Menu } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';

export interface CheckinMenuProps {
  departmentName: string;
  /** The department's cadence; undefined while the read is on its way. */
  checkin: PilotCheckin | undefined;
  onChange: (checkin: PilotCheckin) => void;
  viewOnly: boolean;
}

export function CheckinMenu({ departmentName, checkin, onChange, viewOnly }: CheckinMenuProps): ReactNode {
  const words = PEOPLE.departments.checkin;
  if (checkin === undefined) return <span>—</span>;
  const label = words.of[checkin];
  return (
    <Menu
      label={label}
      accessibleName={`${label}: ${words.menuFor(departmentName)}`}
      variant="quiet"
      size="sm"
      items={PILOT_CHECKIN.map((id) => ({ id, label: words.of[id], ...(viewOnly ? { disabledReason: words.viewOnly } : {}) }))}
      onAction={(id) => {
        const next = PILOT_CHECKIN.find((candidate) => candidate === id);
        if (next !== undefined && next !== checkin) onChange(next);
      }}
    />
  );
}
