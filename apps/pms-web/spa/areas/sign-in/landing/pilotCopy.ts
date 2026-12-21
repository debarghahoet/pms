// The sign-in page's overview in the pilot (pilot branch): what the KPI-and-feedback site is, in the same sections as the full product's page, and the
// static preview of a KPI table. Plain words (docs/design/voice-and-tone.md); no person's name, number or percentage anywhere.
import type { IconName } from '@pms/ui';

export const PILOT_SIGN_IN_PAGE = {
  headline: 'Your KPIs, and how each month is going.',
  lead: 'Your manager agrees KPIs with you. You write short check-ins on them, and they rate each period.',
} as const;

export const PILOT_MODULES: readonly { icon: IconName; title: string; text: string }[] = [
  { icon: 'target', title: 'My KPIs', text: 'Your KPIs, your check-ins and your ratings.' },
  { icon: 'user', title: 'My team', text: 'Your reports’ KPIs, and the ratings to give.' },
  { icon: 'message', title: 'Self feedback', text: 'Tell your manager how things are going.' },
];

export const PILOT_STEPS_SECTION = { title: 'How it runs' } as const;
export const PILOT_STEPS = ['Agree KPIs', 'Write your check-ins', 'Your manager rates each period', 'Share self feedback'] as const;

export const PILOT_AUDIENCES: readonly { title: string; points: readonly string[] }[] = [
  { title: 'Employees', points: ['See the KPIs you work on', 'Write a short check-in when it is due', 'Add KPIs of your own'] },
  { title: 'Managers', points: ['Agree KPIs with each report', 'Rate each KPI at the end of its period', 'Ask for self feedback'] },
  { title: 'Admins', points: ['Add people and set up teams', 'Set how often each team is rated', 'Keep the reporting lines right'] },
];

/** The preview's KPI table: invented KPIs, with the period and the latest rating (a level, drawn as the product's chip) and the period it is for. */
export const PILOT_PREVIEW = {
  title: 'Your KPIs',
  caption: 'A sample of your KPIs',
  columns: { kpi: 'KPI', period: 'Period', rating: 'Latest rating' },
  ratedAfter: (period: string): string => ` · ${period}`,
  rows: [
    { kpi: 'Ship the payments retry service', period: 'Monthly', level: 4, ratedFor: 'Nov 2026' },
    { kpi: 'Keep code review turnaround under a day', period: 'Quarterly', level: 3, ratedFor: 'Q3 2026' },
    { kpi: 'Mentor the two new joiners', period: 'Half-yearly', level: 2, ratedFor: 'H1 2026' },
  ],
} as const;
