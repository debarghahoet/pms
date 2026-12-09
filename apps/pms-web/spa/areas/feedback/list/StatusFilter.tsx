// Requested's filter row: the status in the address, and how many requests it shows (a bar while that is unknown).
import { Select, SelectItem, SkeletonBar, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { type RequestStatus } from '../common/search.ts';
import { FEEDBACK } from '../copy.ts';
import styles from './list.module.css';

const STATUSES = [
  { id: 'all', name: FEEDBACK.filter.all },
  { id: 'open', name: FEEDBACK.status.request.open },
  { id: 'closed', name: FEEDBACK.status.request.closed },
  { id: 'released', name: FEEDBACK.status.request.released },
] as const;

export interface StatusFilterProps {
  /** The status in the address; undefined is "all requests". */
  status: RequestStatus | undefined;
  /** How many requests it shows; null while that is unknown. */
  count: number | null;
  /** The chosen option's key: 'all' or a status. */
  onChange: (key: string) => void;
}

export function StatusFilter({ status, count, onChange }: StatusFilterProps): ReactNode {
  return (
    <Toolbar
      aria-label={FEEDBACK.filter.label}
      start={
        <Select<{ id: string; name: string }> label={FEEDBACK.filter.status} items={STATUSES} value={status ?? 'all'} onChange={(key) => onChange(String(key))}>
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      }
      end={
        <span className={styles.count} aria-live="polite">
          {count === null ? <SkeletonBar width="100%" /> : FEEDBACK.filter.shown(count)}
        </span>
      }
    />
  );
}
