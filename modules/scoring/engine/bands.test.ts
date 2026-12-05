import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { BandMapping } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';
import { bandPoint } from './bands.ts';
import { add, fraction, fromDecimal, type Fraction } from './fraction.ts';

const sub1e9 = (x: Fraction) => add(x, fraction(-1n, 10n ** 9n));

// The pods' illustrative mapping (M8, CFG-029), as in config/programmes/perf-marketing-weekly.yaml.
const M8: BandMapping = {
  key: 'achievement_points',
  input: 'achievement',
  illustrative: true,
  bands: [
    { from: '0', point: 1 },
    { from: '0.8', point: 2 },
    { from: '1.0', point: 3 },
    { from: '1.2', point: 4 },
    { from: '1.5', point: 5 },
  ],
};

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.reason ?? ''}` : 'other';
  }
  return undefined;
}

/** Decimal text for a count of ten-thousandths, as the contracts' Decimal writes it. */
const decimal = (units: number) => `${Math.floor(units / 10_000)}.${String(units % 10_000).padStart(4, '0')}`;

/** Strictly ascending lower bounds from 0, in ten-thousandths, each with a point 1–9. */
const mappings = fc
  .uniqueArray(fc.integer({ min: 1, max: 30_000 }), { minLength: 1, maxLength: 8 })
  .chain((uppers) => {
    const froms = [0, ...uppers.sort((a, b) => a - b)];
    return fc.tuple(fc.constant(froms), fc.array(fc.integer({ min: 1, max: 9 }), { minLength: froms.length, maxLength: froms.length }));
  })
  .map(([froms, points]) => ({ froms, mapping: { key: 'generated', input: 'achievement', illustrative: false, bands: froms.map((from, i) => ({ from: decimal(from), point: points[i] ?? 1 })) } satisfies BandMapping }));

describe('bandPoint (BR-41: lower bounds inclusive, every value in exactly one band)', () => {
  it('maps the M8 example: below 0.8 → 1 · 0.8 to below 1.0 → 2 · 1.0 to below 1.2 → 3 · 1.2 to below 1.5 → 4 · 1.5 and above → 5', () => {
    const cases: [string, number][] = [
      ['0', 1], ['0.7999', 1], ['0.8', 2], ['0.9999', 2], ['1', 3], ['1.1999', 3], ['1.2', 4], ['1.4999', 4], ['1.5', 5], ['1000', 5],
    ];
    for (const [value, point] of cases) expect(bandPoint(fromDecimal(value), M8)).toBe(point);
    expect(bandPoint(fraction(23n, 30n), M8)).toBe(1); // 04 §5.1 week 6: ₹4.6 lakh against ₹6.0 lakh
    expect(bandPoint(fraction(91n, 60n), M8)).toBe(5); // week 25: 9.1 ÷ 6.0
  });

  it('agrees with a scan over integer units for any ascending mapping and value', () => {
    fc.assert(
      fc.property(mappings, fc.integer({ min: 0, max: 40_000_000 }), ({ froms, mapping }, millionths) => {
        // Reference: the last band whose bound, in millionths, is at or below the value. Plain integers, no Fraction.
        let index = 0;
        froms.forEach((from, i) => {
          if (from * 100 <= millionths) index = i;
        });
        expect(bandPoint(fraction(BigInt(millionths), 1_000_000n), mapping)).toBe(mapping.bands[index]?.point);
      }),
    );
  });

  it('gives each band its own point exactly at its lower bound, and the band below one billionth under it', () => {
    fc.assert(
      fc.property(mappings, ({ mapping }) => {
        mapping.bands.forEach((band, i) => {
          const edge = fromDecimal(band.from);
          expect(bandPoint(edge, mapping)).toBe(band.point);
          if (i > 0) expect(bandPoint(sub1e9(edge), mapping)).toBe(mapping.bands[i - 1]?.point);
        });
      }),
    );
  });

  it('treats a value below the first band, or bounds that do not ascend, as bugs (publishing refuses both)', () => {
    expect(reasonOf(() => bandPoint(fraction(-1n, 1000n), M8))).toBe('INTERNAL:scoring_value_below_bands');
    const unsorted: BandMapping = { ...M8, bands: [{ from: '0', point: 1 }, { from: '1.0', point: 3 }, { from: '1.0', point: 4 }] };
    expect(reasonOf(() => bandPoint(fromDecimal('2'), unsorted))).toBe('INTERNAL:scoring_bands_not_ascending');
  });

  it('serves any numeric input, such as the company rating for 05’s performance bands', () => {
    const performance: BandMapping = { key: 'performance', input: 'company_rating', illustrative: false, bands: [{ from: '1', point: 1 }, { from: '3', point: 2 }, { from: '4', point: 3 }] };
    expect([1, 2, 3, 4, 5].map((r) => bandPoint(fraction(BigInt(r), 1n), performance))).toEqual([1, 1, 2, 3, 3]);
  });
});
