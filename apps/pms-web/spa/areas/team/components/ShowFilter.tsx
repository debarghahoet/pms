// "Show: Everyone", the toolbar's filter for the people table: everyone, direct reports, or those who need attention. Shared by the page and its
// skeleton, so it is the same box in both (its options are fixed: the choice is not read from the data).
import { FilterSelect } from '@pms/ui';
import type { ReactNode } from 'react';
import { TEAM } from '../copy.ts';
import type { TeamShow } from '../route.ts';

const OPTIONS = [
  { id: 'direct', name: TEAM.filter.direct },
  { id: 'attention', name: TEAM.filter.attention },
] as const;

export interface ShowFilterProps {
  value: TeamShow | undefined;
  /** Chooses a filter; left out in the skeleton, which shows the control and does nothing. */
  onChange?: (show: TeamShow | undefined) => void;
}

export function ShowFilter({ value, onChange }: ShowFilterProps): ReactNode {
  return (
    <FilterSelect
      label={TEAM.filter.label}
      allLabel={TEAM.filter.everyone}
      options={OPTIONS}
      value={value}
      onChange={(id) => onChange?.(id === 'direct' || id === 'attention' ? id : undefined)}
      labels={{ search: TEAM.filter.search, noMatches: TEAM.filter.noMatches }}
    />
  );
}
