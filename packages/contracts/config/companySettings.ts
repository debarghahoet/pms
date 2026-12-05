// Company settings: home (a), edited by HR admins in the app with a second approver (D5, D64; 13 §2.1, §5).
// The ten home-(a) rows of 13 §5.1, grouped as the screen groups them. Each approved change is a new
// company_settings_version, and each cycle pins the version that was live when it opened (13 §2.2).
// The defaults below are the go-live seed (13 §5.4): D5's calendar and D6's eligibility values.
// Values or ranges marked "proposal" are 13's proposals, not decisions; each comment cites its CFG row.
import { z } from 'zod';
import { Text } from './common.ts';

const Label = Text(40); // CFG-021: 1–40 characters

export const CompanySettings = z.strictObject({
  schemaVersion: z.literal(1).default(1),
  calendar: z
    .strictObject({
      // CFG-001: April (D5). "Any month" as the allowed range is a proposal (CFG-001). Changing it needs the HR sponsor (13 §2.4).
      performanceYearStartMonth: z.int().min(1).max(12).default(4),
      // CFG-002: calendar quarters (D5). The `year_start` option is a proposal (CFG-002).
      quarters: z.enum(['calendar', 'year_start']).default('calendar'),
      // CFG-003: H1 ends with month 6 of the performance year, so 30 September for an April start (D5, T8, PM-01).
      // The range, the end of month 5, 6 or 7, is a proposal (CFG-003).
      midYearEndMonth: z.int().min(5).max(7).default(6),
      // CFG-004: a new joiner's first review on day 90 (D5, D6). The range 30–180 is a proposal (CFG-004).
      firstReviewDay: z.int().min(30).max(180).default(90),
    })
    .prefault({}),
  // CFG-021: the five company scale labels (D64). Definitions and anchors stay in the rating definition (CFG-022).
  ratingScaleLabels: z
    .strictObject({ '1': Label, '2': Label, '3': Label, '4': Label, '5': Label })
    .default(() => ({
      '5': 'Outstanding',
      '4': 'Exceeds expectations',
      '3': 'Meets expectations',
      '2': 'Needs improvement',
      '1': 'Unsatisfactory',
    })),
  // Company starting values that a programme may override in its definition (D6; 13 §2.3).
  eligibility: z
    .strictObject({
      ratingTenureDaysMin: z.int().min(0).max(365).default(90), // CFG-080 (D6, T9, BR-20)
      conversationFromDay: z.int().min(0).max(120).default(15), // CFG-081 (D6, BR-21)
      interns: z.enum(['conversation_only', 'exclude', 'include']).default('conversation_only'), // CFG-082 (D6)
      // CFG-085 (BR-23): the default of 10 days is a proposal (CFG-085); 02 calls it one company value and 08 uses 10.
      joinerMinDaysRemaining: z.int().min(0).max(31).default(10),
    })
    .prefault({}),
  objectives: z
    .strictObject({
      // CFG-054: each team sets 2–5 key results a quarter (D26). The allowed ranges, a minimum of 1–5 and a maximum
      // from the minimum up to 10, are a proposal (CFG-054).
      keyResultsPerTeam: z
        .strictObject({ min: z.int().min(1).max(5).default(2), max: z.int().min(1).max(10).default(5) })
        .prefault({}),
    })
    .prefault({}),
});
export type CompanySettings = z.infer<typeof CompanySettings>;

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) for (const v of Object.values(value)) deepFreeze(v);
  return Object.freeze(value);
}

/** The go-live seed: every default above (13 §5.4). Frozen, because validation shares it as its default calendar. */
export const COMPANY_SETTINGS_SEED: CompanySettings = deepFreeze(CompanySettings.parse({}));
