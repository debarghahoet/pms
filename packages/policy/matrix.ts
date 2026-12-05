// 06 §12 as data (08 §6.4), for the rows check-ins need (WI-LL-09; 08 §A4.2). A basis with no cell gives nothing
// (AZ-29). 06 §12.1 has two check-in rows, Tech and the rest; as in 08 §6.4, one row holds the Tech cells and the
// programme's `visibility.checkinContent` decides the skip-level's and department head's content (AZ-36, D56), which is
// how the programmes encode the split. The assigned reviewer's content follows the rating window, in every programme
// the subject was in (AZ-55 e), so no programme list narrows it. The golden test against 06 §12 follows once T-042 to
// T-045 update it (§A4.2).
import { Audience } from '@pms/contracts/config';
import { type Basis, LEVELS, type Level } from './types.ts';

/** A special action a basis may take on a row (06 §5.3's `permits`). */
export type Permit = 'acknowledge' | 'own_status';

export interface Cell {
  readonly level: Level;
  /** 08 §6.4's `ifProgramme`: content only while the programme's `visibility.checkinContent` lists this audience. */
  readonly ifProgramme?: Audience;
  /** 06's "win" (AZ-55 e): content only while the principal's rating window over the subject is open. */
  readonly whileRatingWindow?: true;
  /** 06 §8: content only on records dated from the delegation's `covers_from`. */
  readonly fromCoversFrom?: true;
  readonly permits?: readonly Permit[];
}

export type Row = 'checkin' | 'action_item';

/**
 * Every relationship here keeps R on "Check-in metadata and completion" (06 §12.1), which is the `metadata` view: so
 * a condition that fails takes a content cell to M, never to nothing.
 */
const OTHERS = {
  primary_manager: { level: 'E' },
  skip_level: { level: 'R', ifProgramme: 'skip_level' }, // D56 decides Tech's skip-level; the programme says
  department_head: { level: 'R', ifProgramme: 'department_head' },
  assigned_reviewer: { level: 'R', whileRatingWindow: true },
  delegate: { level: 'E', fromCoversFrom: true },
  hr_admin: { level: 'M' }, // M; content only through a case (D3 = b), not built
  hrbp: { level: 'M' }, // in scope
  programme_owner: { level: 'M' }, // own programme
  system_admin: { level: 'tech' },
} as const satisfies Partial<Record<Basis, Cell>>;

export const MATRIX = {
  // 06 §12.1 "Tech check-ins, including the concern flag": R, C for Self (B-07 acknowledges; D83's note)
  checkin: { self: { level: 'C', permits: ['acknowledge'] }, ...OTHERS },
  // 06 §12.1 "Action items": R and E own status for Self; the rest as the check-in they came from (06 §7.1)
  action_item: { self: { level: 'R', permits: ['own_status'] }, ...OTHERS },
} as const satisfies Record<Row, Partial<Record<Basis, Cell>>>;

const RANK_R = LEVELS.indexOf('R');

/** The audiences a row's content can reach at most: 06 §7.1's ceiling, which contracts' CONTENT_CEILING copies. */
export function contentCeiling(row: Row): Audience[] {
  const cells: Partial<Record<Basis, Cell>> = MATRIX[row];
  return Audience.options.filter((a) => {
    const cell = cells[a];
    return cell !== undefined && LEVELS.indexOf(cell.level) >= RANK_R;
  });
}
