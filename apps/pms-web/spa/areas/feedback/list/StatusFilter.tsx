// Requested's toolbar: the status as a compact chip with its label inside ("Status: All requests"), in the address.
import { Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { FilterChip } from '../../_kit/FilterChip.tsx';
import { type RequestStatus } from '../common/search.ts';
import { FEEDBACK } from '../copy.ts';

const STATUSES = [
  { id: 'all', name: FEEDBACK.filter.all },
  { id: 'open', name: FEEDBACK.status.request.open },
  { id: 'closed', name: FEEDBACK.status.request.closed },
  { id: 'released', name: FEEDBACK.status.request.released },
] as const;

export interface StatusFilterProps {
  /** The status in the address; undefined is "all requests". */
  status: RequestStatus | undefined;
  /** The chosen option's key: 'all' or a status. */
  onChange: (key: string) => void;
}

export function StatusFilter({ status, onChange }: StatusFilterProps): ReactNode {
  return (
    <Toolbar
      aria-label={FEEDBACK.filter.label}
      end={<FilterChip label={FEEDBACK.filter.status} value={STATUSES.find((option) => option.id === (status ?? 'all'))?.name ?? FEEDBACK.filter.all} icon="filter" options={STATUSES} onChange={onChange} />}
    />
  );
}
