// Band mapping (BR-41): each lower bound is inclusive and every value falls in exactly one band. It works on any
// numeric input (02 §3.8): KPI achievement here, and 05's potential and performance bands later (D40, D41).
// Publishing already refuses gaps and overlaps (CFG_BAND_GAP, CFG_BAND_OVERLAP); a mapping that breaks them here is a bug.
import type { BandMapping } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';
import { compare, fromDecimal, type Fraction } from './fraction.ts';

/** The point of the band whose lower bound is the greatest one at or below `value`. */
export function bandPoint(value: Fraction, mapping: BandMapping): number {
  let point: number | undefined;
  let previous: Fraction | undefined;
  for (const band of mapping.bands) {
    const from = fromDecimal(band.from);
    if (previous !== undefined && compare(from, previous) <= 0) throw new AppError('INTERNAL', { reason: 'scoring_bands_not_ascending' });
    previous = from;
    if (compare(value, from) >= 0) point = band.point;
  }
  if (point === undefined) throw new AppError('INTERNAL', { reason: 'scoring_value_below_bands' });
  return point;
}
