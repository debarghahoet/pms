// The sign-in page's overview: its words and its synthetic demo content. Only the lazy pages import this file, so the
// eager route files stay light. Plain words, no company, brand or real person names (docs/design/voice-and-tone.md);
// every name, goal and number in PREVIEW is invented.
import type { IconName } from '@pms/ui';

export const MODULES_SECTION = { title: "What's inside" } as const;

/** One card for each part of the product: a title and one line. */
export const MODULES: readonly { icon: IconName; title: string; text: string }[] = [
  { icon: 'goal', title: 'Goals and OKRs', text: 'Goals run from the company down to each person.' },
  { icon: 'target', title: 'Targets', text: 'Entries and pace for roles that run on numbers.' },
  { icon: 'calendar', title: '1:1s', text: 'Agendas, notes and action items in one place.' },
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

/** The hero's product preview: decorative, so none of it is in the accessibility tree. */
export const PREVIEW = {
  /** What each change is against, as the product words it on Home. */
  period: 'vs last month',
  /** Each tile's figure and its change; every change is a rise in a measure where more is better, so the kit's Delta draws it green. */
  kpis: [
    { label: 'Goal progress', value: 68, unit: '%', tone: 'positive', delta: 6, deltaUnit: 'pts' },
    { label: '1:1s held', value: 14, unit: '', tone: 'neutral', delta: 3, deltaUnit: '' },
    { label: 'Feedback given', value: 23, unit: '', tone: 'neutral', delta: 8, deltaUnit: '' },
  ],
  goals: {
    title: 'Goal alignment',
    /** A goal tree, flattened: how deep each row is, and who or what it belongs to. */
    rows: [
      { kind: 'company', depth: 0, title: 'Grow repeat orders', meta: 'Company', percent: 68 },
      { kind: 'department', depth: 1, title: 'Launch loyalty programme', meta: 'Marketing', percent: 74 },
      { kind: 'person', depth: 2, title: 'Send three campaigns', meta: 'Meera Rao', percent: 81 },
      { kind: 'person', depth: 2, title: 'Build the referral page', meta: 'Arjun Nair', percent: 58 },
    ],
  },
  chart: {
    title: 'Progress this quarter',
    /** Average progress at the end of each week so far, in percent. */
    weeks: [4, 11, 19, 27, 38, 47, 56, 65, 72],
    /** The weeks in a quarter: the pace line runs from 0 at the start to 100 at the end. */
    length: 13,
    ticks: ['W1', 'W4', 'W7', 'W10', 'W13'],
    callout: 'W9 · 72%',
  },
} as const;
