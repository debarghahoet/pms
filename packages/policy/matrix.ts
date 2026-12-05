// 06 §12 as data (08 §6.4), for the rows check-ins need (WI-LL-09; 08 §A4.2). A basis with no cell gives nothing
// (AZ-29). 06 §12.1 has two check-in rows, Tech and the rest; here one row sits at 06 §7.1's content ceiling and
// each programme's `visibility.checkinContent` narrows it (AZ-36), which is how the programmes encode that split.
// The golden test against 06 §12 follows once T-042 to T-045 update it (§A4.2).
import type { Audience } from '@pms/contracts/config';
import type { Basis, Level } from './types.ts';

/** A special action a basis may take on a row (06 §5.3's `permits`). */
export type Permit = 'acknowledge' | 'own_status';

export interface Cell {
  readonly level: Level;
  /** The level is on content, which the programme's audience narrows to metadata (06 §7.1, AZ-36). */
  readonly audience?: Audience;
  /** AZ-55 e: content only while the principal's rating window over the subject is open ("win"). */
  readonly whileRatingWindow?: true;
  /** 06 §8: content only on records dated from the delegation's `covers_from`. */
  readonly fromCoversFrom?: true;
  readonly permits?: readonly Permit[];
}

export type Row = 'checkin' | 'action_item';

/**
 * Below a content level, every relationship here keeps R on "Check-in metadata and completion" (06 §12.1), which is
 * the `metadata` view: so narrowing takes a content cell to M, never to nothing.
 */
export const MATRIX = {
  // 06 §12.1 "Tech check-ins, including the concern flag" at the ceiling; §12.2 "Check-ins … and action items"
  checkin: {
    self: { level: 'C', audience: 'self', permits: ['acknowledge'] }, // R, C (B-07 acknowledges; D83's note)
    primary_manager: { level: 'E', audience: 'primary_manager' },
    skip_level: { level: 'R', audience: 'skip_level' },
    department_head: { level: 'R', audience: 'department_head' },
    assigned_reviewer: { level: 'R', audience: 'assigned_reviewer', whileRatingWindow: true },
    delegate: { level: 'E', audience: 'delegate', fromCoversFrom: true },
    hr_admin: { level: 'M' }, // M; content only through a case (D3 = b), not built
    hrbp: { level: 'M' }, // in scope
    programme_owner: { level: 'M' }, // own programme
    system_admin: { level: 'tech' },
  },
  // 06 §12.1 "Action items": R; E own status for Self; the rest as the check-in they came from
  action_item: {
    self: { level: 'R', audience: 'self', permits: ['own_status'] },
    primary_manager: { level: 'E', audience: 'primary_manager' },
    skip_level: { level: 'R', audience: 'skip_level' },
    department_head: { level: 'R', audience: 'department_head' },
    assigned_reviewer: { level: 'R', audience: 'assigned_reviewer', whileRatingWindow: true },
    delegate: { level: 'E', audience: 'delegate', fromCoversFrom: true },
    hr_admin: { level: 'M' },
    hrbp: { level: 'M' },
    programme_owner: { level: 'M' },
    system_admin: { level: 'tech' },
  },
} as const satisfies Record<Row, Partial<Record<Basis, Cell>>>;

/** The audiences a row's content can reach at most: 06 §7.1's ceiling (contracts' CONTENT_CEILING must match). */
export function contentCeiling(row: Row): Audience[] {
  const cells: Partial<Record<Basis, Cell>> = MATRIX[row];
  return Object.values(cells).flatMap((c) => (c.audience === undefined ? [] : [c.audience]));
}
