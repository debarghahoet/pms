// Home (d): fixed rules and floors that bound configuration (13 §1.2 rules 2 and 3, §1.3, §1.4).
// Each value is declared once, under its CFG-ID; schemas, validators and engines import the name.
// Changing one is a reviewed code change approved by the Tech lead and the HR sponsor (13 §2.1, code D).

/** CFG-020: the company scale has 5 points (D4). */
export const COMPANY_SCALE_POINTS = 5;
/** CFG-025: BR-50's "below meets" is measured from 3, the same line in every programme. Replaces 08's `appliesBelow`. */
export const MEETS_POINT = 3;
/** CFG-008: the two rating moments and the period each covers (PM-01, PM-18). */
export const RATING_MOMENT_PERIOD = { mid_year: 'H1', annual: 'full_year' } as const;
export const RATING_MOMENTS = ['mid_year', 'annual'] as const;
/** CFG-006: every date, window and job is in IST (00 conventions, NFR-23). */
export const BUSINESS_TIME_ZONE = 'Asia/Kolkata';
/** CFG-007: due dates fall on Monday to Friday; there is no holiday calendar in v1 (09 §7.3). ISO weekdays, 1 = Monday. */
export const WORKING_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5];
/** CFG-084: people on notice are waived (D6, BR-22). Other treatments are Later. */
export const ON_NOTICE = 'waive';
/** CFG-126: feedback k is at least 3; anonymous mode needs at least k nominees (D54, BR-53, AZ-97). */
export const FEEDBACK_K_FLOOR = 3;
/** CFG-129: two 360 rounds a year, one before each rating moment, for every team (D26). Evidence only (PM-10). */
export const FEEDBACK_ROUNDS_PER_YEAR = 2;
/** CFG-131: rating and KPI distributions suppress groups below 5 (D44 (proposed), AZ-46). */
export const DISTRIBUTION_K_FLOOR = 5;
/** CFG-132: the talent grid suppresses groups below 10 (D44 (proposed), AZ-46). */
export const TALENT_GRID_K_FLOOR = 10;
/** CFG-053: leadership's objectives cover the two halves of the performance year: to CFG-003, then to the year end (D26). */
export const OBJECTIVE_PERIODS = ['H1', 'H2'] as const;
/** CFG-055: key results are set each quarter, each links to exactly one objective; no progress maths, no cascade (D26). */
export const KEY_RESULT_PERIOD = 'quarter';
/** CFG-056: outcome goals are set each quarter (D26). */
export const GOAL_PERIOD = 'quarter';
/** CFG-059: a goal or KPI without a team key-result link warns; it doesn't block (proposal, 13 open question 5). */
export const KEY_RESULT_LINK_MISSING = 'warn';
