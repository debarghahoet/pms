// Requested's toolbar: the status as a compact select with its label inside ("Status: All requests"), in the address.
import { FilterSelect, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { type RequestStatus } from '../common/search.ts';
import { FEEDBACK } from '../copy.ts';

const STATUSES = [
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
      end={<FilterSelect label={FEEDBACK.filter.status} allLabel={FEEDBACK.filter.all} options={STATUSES} value={status} onChange={(id) => onChange(id ?? 'all')} />}
    />
  );
}
