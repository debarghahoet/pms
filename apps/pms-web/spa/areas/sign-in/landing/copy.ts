// The sign-in page's overview: its words and its synthetic demo content. Only the lazy pages import this file, so the
// eager route files stay light. Plain words, no company, brand or real person names (docs/design/voice-and-tone.md);
// every name, goal and number in PREVIEW is invented.
import type { IconName } from '@pms/ui';
import { pointsWord } from '../../../shared/counts.ts';

export const MODULES_SECTION = { title: "What's inside" } as const;

/** One card for each part of the product: a title and one line. */
export const MODULES: readonly { icon: IconName; title: string; text: string }[] = [
  { icon: 'goal', title: 'Goals and OKRs', text: 'Goals run from the company down to each person.' },
  { icon: 'target', title: 'Targets', text: 'Entries and pace for roles that run on numbers.' },
  { icon: 'calendar', title: '1:1s', text: 'Notes and follow-ups from each conversation.' },
  { icon: 'message', title: '360 feedback', text: 'Ask peers and reports how your work lands.' },
  { icon: 'clipboard', title: 'Reviews and calibration', text: 'Self and manager reviews, then a 9-box.' },
  { icon: 'insights', title: 'Insights', text: 'Progress and trends across teams and quarters.' },
];

export const QUARTER_SECTION = { title: 'How a quarter runs' } as const;

export const QUARTER_STEPS = [
  'Set goals',
  'Check in',
  '1:1s',
  'Feedback',
  'Self and manager review',
  'Calibration',
  'Results',
] as const;

export const AUDIENCES_SECTION = { title: 'Who it is for' } as const;

export const AUDIENCES: readonly { title: string; points: readonly string[] }[] = [
  {
    title: 'Employees',
    points: ['See how your goals fit the company’s', 'Ask for feedback, and give it', 'Write your self review'],
  },
  {
    title: 'Managers',
    points: ['Approve goals and follow your team’s progress', 'Keep 1:1s and notes with each report', 'Review your team and calibrate'],
  },
  {
    title: 'HR admins',
    points: ['Add people and set up departments', 'Open review cycles and run calibration', 'Publish results when they are ready'],
  },
];

export const CLOSING = {
  title: 'Already invited?',
  body: 'Sign in with your work Google account.',
  action: 'Sign in',
  footer: '© 2026 PMS',
} as const;

/** Average progress at the end of each week so far, in percent: the one series the preview's tile, tree and chart all read, so they cannot disagree. */
const WEEKS = [4, 11, 19, 27, 38, 47, 56, 65, 72] as const;
/** How many weeks back the tile's change is counted from. */
const SPAN_WEEKS = 4;
const LATEST: number = WEEKS[WEEKS.length - 1] ?? 0;
const CHANGE: number = LATEST - (WEEKS[WEEKS.length - 1 - SPAN_WEEKS] ?? 0);

/** The hero's product preview: decorative, so none of it is in the accessibility tree. */
export const PREVIEW = {
  /** What each change is against: the weeks back the goal tile's change is counted over, named as they are. */
  period: `vs ${SPAN_WEEKS} weeks ago`,
  /** Each tile's figure and its change; every change is a rise in a measure where more is better, so the kit's Delta draws it green. The goal tile is the chart's latest point, and its change is the chart's change over `SPAN_WEEKS` weeks. */
  kpis: [
    { label: 'Goal progress', value: LATEST, unit: '%', tone: 'positive', delta: CHANGE, deltaUnit: pointsWord(CHANGE) },
    { label: '1:1s held', value: 14, unit: '', tone: 'neutral', delta: 3, deltaUnit: '' },
    { label: 'Feedback given', value: 23, unit: '', tone: 'neutral', delta: 8, deltaUnit: '' },
  ],
  goals: {
    title: 'Goal alignment',
    /** A goal tree, flattened: how deep each row is, and who or what it belongs to. The company row is the tile's figure; the people's average makes the department's. */
    rows: [
      { kind: 'company', depth: 0, title: 'Grow repeat orders', meta: 'Company', percent: LATEST },
      { kind: 'department', depth: 1, title: 'Launch loyalty programme', meta: 'Marketing', percent: LATEST },
      { kind: 'person', depth: 2, title: 'Send three campaigns', meta: 'Meera Rao', percent: 81 },
      { kind: 'person', depth: 2, title: 'Build the referral page', meta: 'Arjun Nair', percent: 63 },
    ],
  },
  chart: {
    title: 'Progress this quarter',
    /** Average progress at the end of each week so far, in percent. */
    weeks: WEEKS,
    /** The weeks in a quarter: the pace line runs from 0 at the start to 100 at the end. */
    length: 13,
    ticks: ['W1', 'W4', 'W7', 'W10', 'W13'],
    /** The latest week and its figure, from the series. */
    callout: `W${WEEKS.length} · ${LATEST}%`,
  },
} as const;
