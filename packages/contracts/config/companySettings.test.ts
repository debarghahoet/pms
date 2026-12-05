import { describe, expect, it } from 'vitest';
import { COMPANY_SETTINGS_SEED } from './companySettings.ts';
import { ProgrammeDefinition } from './programme.ts';
import { effectiveEligibility, effectiveFirstReviewDay, effectiveJoinerMinDaysRemaining } from './resolve.ts';
import { validateCompanySettings } from './validate.ts';

const codes = (json: unknown) => validateCompanySettings(json).issues.map((i) => i.code);

describe('Company settings (13 §5)', () => {
  it('seeds the ten home-(a) rows with D5, D6 and D26 values', () => {
    expect(COMPANY_SETTINGS_SEED).toEqual({
      schemaVersion: 1,
      calendar: { performanceYearStartMonth: 4, quarters: 'calendar', midYearEndMonth: 6, firstReviewDay: 90 },
      ratingScaleLabels: {
        '1': 'Unsatisfactory',
        '2': 'Needs improvement',
        '3': 'Meets expectations',
        '4': 'Exceeds expectations',
        '5': 'Outstanding',
      },
      eligibility: { ratingTenureDaysMin: 90, conversationFromDay: 15, interns: 'conversation_only', joinerMinDaysRemaining: 10 },
      objectives: { keyResultsPerTeam: { min: 2, max: 5 } },
    });
    expect(validateCompanySettings({}).issues).toEqual([]);
  });

  it('checks each value against its range on save', () => {
    expect(codes({ calendar: { firstReviewDay: 200 } })).toEqual(['CFG_RANGE']);
    expect(codes({ calendar: { performanceYearStartMonth: 13 } })).toEqual(['CFG_RANGE']);
    expect(codes({ eligibility: { interns: 'sometimes' } })).toEqual(['CFG_VALUE']);
    expect(codes({ objectives: { keyResultsPerTeam: { max: 11 } } })).toEqual(['CFG_RANGE']);
    expect(codes({ holidays: [] })).toEqual(['CFG_UNKNOWN_KEY']);
  });

  it('cross-checks quarters against the start month (CFG-002), labels (CFG-021) and key-result limits (CFG-054)', () => {
    expect(codes({ calendar: { performanceYearStartMonth: 2 } })).toEqual(['CFG_CALENDAR_QUARTERS']);
    expect(codes({ calendar: { performanceYearStartMonth: 2, quarters: 'year_start' } })).toEqual([]);
    expect(codes({ calendar: { performanceYearStartMonth: 7 } })).toEqual([]);
    const labels = { ...COMPANY_SETTINGS_SEED.ratingScaleLabels, '2': 'meets expectations' };
    expect(codes({ ratingScaleLabels: labels })).toEqual(['CFG_LABELS_DUPLICATE']);
    expect(codes({ objectives: { keyResultsPerTeam: { min: 4, max: 3 } } })).toEqual(['CFG_RANGE_ORDER']);
  });
});

describe('precedence: the programme value, else the company default (13 §2.3)', () => {
  const settings = { ...COMPANY_SETTINGS_SEED, eligibility: { ...COMPANY_SETTINGS_SEED.eligibility, conversationFromDay: 20 } };
  const programme = (extra: Record<string, unknown>) =>
    ProgrammeDefinition.parse({
      kind: 'programme', schemaVersion: 1, programme: 'sample', title: 'Sample', ownerRole: 'programme_owner',
      population: { rules: [{ departments: ['<department>'] }] }, conversationFrequency: null,
      reviewers: { default: 'primary_manager_at_open' },
      forms: [{ key: 'form_a', title: 'Form', questions: [{ type: 'text', id: 'notes', label: 'Notes', required: true, maxChars: 100 }] }],
      components: [{ key: 'check', type: 'checkin', label: 'Check-in', gate: 'G1', cadence: 'on_demand', actor: 'reviewer_or_delegate', form: 'form_a', acknowledge: {}, eligibility: { employmentTypes: ['employee'] } }],
      visibility: { checkinContent: ['self', 'primary_manager'], hrContent: 'case_grant_only' },
      sop: { blocks: [{ key: 'intro', body: '<intro>' }] },
      ...extra,
    });

  it('falls back to Company settings when the programme leaves a value out', () => {
    const p = programme({ firstReview: { component: 'check' } });
    const c = p.components[0];
    if (c?.type !== 'checkin') throw new Error('expected a check-in');
    expect(effectiveEligibility(c.eligibility, settings)).toEqual({
      conversationFromDay: 20, ratingTenureDaysMin: 90, employmentTypes: ['employee'], interns: 'conversation_only', onNotice: 'waive',
    });
    expect(effectiveJoinerMinDaysRemaining(p, settings)).toBe(10);
    expect(effectiveFirstReviewDay(p, settings)).toBe(90);
    expect(effectiveFirstReviewDay(programme({}), settings)).toBeUndefined();
  });

  it('uses the programme value when present', () => {
    const p = programme({ joinerMinDaysRemaining: 3, firstReview: { component: 'check', day: 60 } });
    expect(effectiveJoinerMinDaysRemaining(p, settings)).toBe(3);
    expect(effectiveFirstReviewDay(p, settings)).toBe(60);
    expect(effectiveEligibility({ employmentTypes: ['intern'], interns: 'include', conversationFromDay: 0, onNotice: 'waive' }, settings)).toMatchObject({
      conversationFromDay: 0, interns: 'include',
    });
  });
});
