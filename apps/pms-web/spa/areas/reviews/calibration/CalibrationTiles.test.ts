import type { WsReviewCalibration } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { PAGE_SIZE } from './CalibrationList.tsx';
import { calibrationCounts } from './CalibrationTiles.tsx';

const row = (proposedGrade: string | null, finalGrade: string | null, own = false) => ({ own, proposedGrade, finalGrade });
const calibration = (rows: ReturnType<typeof row>[], state = 'calibration') => ({ cycle: { state }, rows }) as unknown as WsReviewCalibration;

describe('calibration tiles', () => {
  it('count the people still waiting on a manager, so no tile repeats the distribution legend total (rule 5.3)', () => {
    const counts = calibrationCounts(calibration([row('meets', null), row('meets', null), row('exceeds', 'exceeds'), row(null, null), row(null, null), row('meets', null, true)]));
    expect(counts.cycle).toBe(5); // the admin's own review is held back
    expect(counts.waiting).toBe(2);
    expect(counts.graded).toBe(1);
    // the legend counts everyone with a grade, proposed or final: 3 here, which is no tile's figure
    const withGrade = counts.cycle - counts.waiting;
    expect([counts.cycle, counts.waiting, counts.graded, counts.published]).not.toContain(withGrade);
  });

  it('pages the table by the standard\'s ten rows (ui-standards 4, "Table"), not five', () => {
    expect([10, 25]).toContain(PAGE_SIZE);
  });

  it('colours "Waiting on a manager" purple, the state map\'s waiting tone, once someone is waiting (O-21)', () => {
    expect(countTone('waiting', 6)).toBe('waiting');
    expect(countTone('waiting', 0)).toBeUndefined();
    expect(readFileSync(new URL('./CalibrationTiles.tsx', import.meta.url), 'utf8')).toMatch(/label=\{T\.waiting\}[^\n]*tone=\{countTone\('waiting', counts\.waiting\)\}/);
  });
});
