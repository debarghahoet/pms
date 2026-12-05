import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Scale } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';
import { addDays, type IsoDate } from '@pms/platform/time';
import { compare, displayFixed, fraction, fromDecimal, type Fraction } from './fraction.ts';
import { companyEquivalent, deviatesFromSuggestion, suggestion, type ScoredWeek, type SuggestionRule } from './suggestion.ts';

const RULE: SuggestionRule = { minWeeks: 8, rounding: 'half_up_once' }; // config/company-rating/company-rating.yaml
const H1: { from: string; to: string } = { from: '2027-04-01', to: '2027-09-30' };
const YEAR = { from: '2027-04-01', to: '2028-03-31' };
const FIRST_MONDAY = '2027-04-05' as IsoDate;

const cents = (c: number) => fraction(BigInt(c), 100n);
/** The 52 Mondays of the 2027 performance year, the most any property below uses. */
const MONDAYS = Array.from({ length: 52 }, (_, i) => addDays(FIRST_MONDAY, 7 * i));
const mondayAt = (i: number) => MONDAYS[i] ?? FIRST_MONDAY;
/** Finalised weeks on consecutive Mondays from 5 April 2027; `null` is a waived week. */
function weeksOf(scores: readonly (string | null)[], start: IsoDate = FIRST_MONDAY): ScoredWeek[] {
  return scores.map((s, i) => {
    const weekOn = addDays(start, 7 * i);
    return s === null ? { weekOn, finalised: false } : { weekOn, finalised: true, score: fromDecimal(s) };
  });
}

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.reason ?? ''}` : 'other';
  }
  return undefined;
}

// 04 §5.1: a media buyer's H1, by month. Week 11, in June, is waived for leave.
const H1_SCORES = [
  '3.00', '2.60', '2.60', '3.00',
  '3.00', '1.80', '3.00', '3.40',
  '4.00', '3.40', null, '3.80', '3.00',
  '2.00', '2.60', '3.00', '3.00',
  '3.80', '3.80', '3.00', '4.00',
  '3.80', '3.80', '3.40', '4.80', '3.40',
];

describe('suggestion: golden cases from 04 §5.1 (PM-05, D33)', () => {
  it('H1: 25 finalised weeks, the waived one excluded; mean 81.00 ÷ 25 = 3.24 → 3', () => {
    const s = suggestion(weeksOf(H1_SCORES), H1, RULE);
    expect(s).toEqual({ basis: 'weekly_scores', value: 3, mean: fraction(81n, 25n), weeks: 25 });
    expect(s.basis === 'weekly_scores' && displayFixed(s.mean, 2)).toBe('3.24');
  });

  it('the annual uses every week of the year: H2 at 3.70 gives 3.47 → 3, at 3.80 gives 3.53 → 4', () => {
    const year = (h2: string) => suggestion(weeksOf([...H1_SCORES, ...Array<string>(26).fill(h2)]), YEAR, RULE);
    const [low, high] = [year('3.70'), year('3.80')];
    expect(low).toMatchObject({ basis: 'weekly_scores', value: 3, weeks: 51 });
    expect(high).toMatchObject({ basis: 'weekly_scores', value: 4, weeks: 51 });
    expect(low.basis === 'weekly_scores' && displayFixed(low.mean, 2)).toBe('3.47');
    expect(high.basis === 'weekly_scores' && displayFixed(high.mean, 2)).toBe('3.52'); // 3.5255…: shown truncated, still ≥ 3.50
  });
});

describe('suggestion: which weeks count (PM-05, PM-17, 08 §5.6)', () => {
  it('needs the rule’s minimum: 7 finalised weeks give no suggestion, 8 do', () => {
    expect(suggestion(weeksOf(Array<string>(7).fill('3.00')), H1, RULE)).toEqual({ basis: 'insufficient_weeks', weeks: 7 });
    expect(suggestion(weeksOf(Array<string>(8).fill('3.00')), H1, RULE)).toMatchObject({ basis: 'weekly_scores', value: 3, weeks: 8 });
  });

  it('counts finalised weeks only: drafts and waived weeks are left out', () => {
    const weeks: ScoredWeek[] = [...weeksOf(Array<string>(7).fill('4.00')), { weekOn: '2027-05-24', finalised: false }];
    expect(suggestion(weeks, H1, RULE)).toEqual({ basis: 'insufficient_weeks', weeks: 7 });
  });

  it('counts a week whose Monday is in the period, even if it ends after it, and not one whose Monday is before it', () => {
    const weeks = weeksOf(Array<string>(9).fill('2.00'), '2027-08-02' as IsoDate); // Mondays 2 Aug … 27 Sep
    const before: ScoredWeek = { weekOn: '2027-03-29', finalised: true, score: cents(500) }; // runs into April
    expect(suggestion([before, ...weeks], H1, RULE)).toMatchObject({ value: 2, weeks: 9 });
    const after: ScoredWeek = { weekOn: '2027-10-04', finalised: true, score: cents(500) };
    expect(suggestion([...weeks, after], H1, RULE)).toMatchObject({ value: 2, weeks: 9 });
  });

  it('refuses a malformed period or week, and a week counted twice, as bugs', () => {
    const eight = weeksOf(Array<string>(8).fill('3.00'));
    expect(reasonOf(() => suggestion(eight, { from: '2027-09-30', to: '2027-04-01' }, RULE))).toBe('INTERNAL:scoring_rating_period');
    expect(reasonOf(() => suggestion(eight, { from: '2027-04-01', to: '2027-02-30' }, RULE))).toBe('INTERNAL:scoring_rating_period');
    expect(reasonOf(() => suggestion([{ weekOn: '5 Apr 2027', finalised: false }], H1, RULE))).toBe('INTERNAL:scoring_week_on');
    const [first] = eight;
    expect(reasonOf(() => suggestion(first ? [...eight, first] : eight, H1, RULE))).toBe('INTERNAL:scoring_duplicate_week');
  });

  it('D4: weekly scores above 5.00 would leave the company scale, so they are a bug', () => {
    expect(reasonOf(() => suggestion(weeksOf(Array<string>(8).fill('7.00')), H1, RULE))).toBe('INTERNAL:scoring_suggestion_off_company_scale');
  });
});

describe('suggestion: rounding half up once (D33, D74, CFG-032)', () => {
  it('08 §5.6 boundary cases: a mean of 2.495 → 2, 2.5 → 3, 2.505 → 3, never rounded twice', () => {
    const mean = (last: string) => suggestion(weeksOf([...Array<string>(7).fill('2.50'), last]), H1, RULE);
    expect(mean('2.46')).toMatchObject({ value: 2, mean: fromDecimal('2.495') });
    expect(mean('2.50')).toMatchObject({ value: 3, mean: fromDecimal('2.5') });
    expect(mean('2.54')).toMatchObject({ value: 3, mean: fromDecimal('2.505') });
  });

  const weekCents = fc.array(fc.integer({ min: 100, max: 500 }), { minLength: 8, maxLength: 52 });
  const asWeeks = (list: readonly number[]): ScoredWeek[] => list.map((c, i) => ({ weekOn: mondayAt(i), finalised: true, score: cents(c) }));
  const valueOf = (list: readonly number[]) => {
    const s = suggestion(asWeeks(list), YEAR, RULE);
    if (s.basis !== 'weekly_scores') throw new Error('expected a suggestion');
    return s.value;
  };

  it('matches a decimal reference on 10⁵ random periods: truncated tenths, then one digit decides', () => {
    fc.assert(
      fc.property(weekCents, (list) => {
        const total = list.reduce((a, b) => a + b, 0); // hundredths
        const tenths = Math.floor((10 * total) / (100 * list.length)); // exact: integers well below 2⁵³
        const reference = Math.floor(tenths / 10) + (tenths % 10 >= 5 ? 1 : 0);
        const value = valueOf(list);
        expect(value).toBe(reference);
        expect(value >= 1 && value <= 5).toBe(true);
      }),
      { numRuns: 100_000 },
    );
  });

  it('does not depend on the order of the weeks', () => {
    fc.assert(
      fc.property(weekCents.chain((list) => fc.tuple(fc.constant(list), fc.shuffledSubarray(list, { minLength: list.length, maxLength: list.length }))), ([list, shuffled]) => {
        expect(valueOf(shuffled)).toBe(valueOf(list));
      }),
    );
  });

  // Ties are rare at random, so build them: pairs k.50 ± d average exactly k.50.
  const ties = fc
    .tuple(fc.integer({ min: 1, max: 4 }), fc.array(fc.integer({ min: 0, max: 50 }), { minLength: 4, maxLength: 25 }), fc.boolean())
    .map(([k, offsets, extra]) => ({ k, list: [...offsets.flatMap((d) => [k * 100 + 50 - d, k * 100 + 50 + d]), ...(extra ? [k * 100 + 50] : [])] }));

  it('equals Math.round on exact halves: a mean of k.50 suggests k + 1', () => {
    fc.assert(
      fc.property(ties, ({ k, list }) => {
        expect(valueOf(list)).toBe(Math.round(k + 0.5));
      }),
    );
  });

  it('one hundredth of a week below an exact half suggests k', () => {
    fc.assert(
      fc.property(ties, ({ k, list }) => {
        const top = list.indexOf(Math.max(...list));
        expect(valueOf(list.map((c, i) => (i === top ? c - 1 : c)))).toBe(k);
      }),
    );
  });

  it('stays exact for any denominators (D74): the largest k whose k − ½ the mean reaches', () => {
    const score = fc.tuple(fc.integer({ min: 1, max: 1000 }), fc.integer({ min: 0, max: 4000 })).map(([den, part]) => fraction(BigInt(den + Math.floor((part * den) / 1000)), BigInt(den)));
    fc.assert(
      fc.property(fc.array(score, { minLength: 8, maxLength: 52 }), (scores) => {
        const s = suggestion(scores.map((x, i) => ({ weekOn: mondayAt(i), finalised: true, score: x })), YEAR, RULE);
        if (s.basis !== 'weekly_scores') throw new Error('expected a suggestion');
        const reference = [1, 2, 3, 4, 5].filter((k) => compare(s.mean, fraction(BigInt(2 * k - 1), 2n)) >= 0).pop();
        expect(s.value).toBe(reference);
        const total = scores.reduce((acc: Fraction, x) => fraction(acc.num * x.den + x.num * acc.den, acc.den * x.den), fraction(0n, 1n));
        expect(compare(s.mean, fraction(total.num, total.den * BigInt(scores.length)))).toBe(0);
      }),
    );
  });
});

describe('the reviewer decides (PM-06, D33, BR-46)', () => {
  const s = suggestion(weeksOf(H1_SCORES), H1, RULE);
  const none = suggestion(weeksOf(['3.00']), H1, RULE);

  it('a rating equal to the suggestion confirms it; any other differs and needs a reason', () => {
    expect(deviatesFromSuggestion(s, 3)).toBe(false);
    expect(deviatesFromSuggestion(s, 4)).toBe(true);
    expect(deviatesFromSuggestion(s, 1)).toBe(true);
  });

  it('without a suggestion (fewer than 8 weeks) nothing differs from it', () => {
    expect([1, 2, 3, 4, 5].map((r) => deviatesFromSuggestion(none, r))).toEqual([false, false, false, false, false]);
  });

  it('D4: the rating is a point of the 5-point company scale', () => {
    for (const bad of [0, 6, 2.5]) expect(reasonOf(() => deviatesFromSuggestion(s, bad))).toBe('VALIDATION_FAILED:');
  });
});

describe('companyEquivalent (D4, PM-04, BR-46: a team scale shown on the company scale)', () => {
  const product = Scale.parse({
    key: 'product_4pt',
    points: [2, 3, 4, 5].map((companyEquivalent, i) => ({ value: i + 1, label: `Level ${i + 1}`, descriptor: 'Synthetic', companyEquivalent })),
  });

  it('shows Product’s 4-point scale as company 2, 3, 4 and 5', () => {
    expect([1, 2, 3, 4].map((v) => companyEquivalent(product, v))).toEqual([2, 3, 4, 5]);
  });

  it('has nothing to show for an unmapped scale, and refuses a value off the scale', () => {
    const unmapped = Scale.parse({ key: 'plain', points: [1, 2].map((value) => ({ value, label: String(value), descriptor: 'Synthetic' })) });
    expect(companyEquivalent(unmapped, 1)).toBeUndefined();
    expect(reasonOf(() => companyEquivalent(product, 5))).toBe('INTERNAL:scoring_value_off_scale');
  });
});
