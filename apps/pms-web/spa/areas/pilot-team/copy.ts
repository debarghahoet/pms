// My team's words in the pilot: a manager's direct reports and their KPIs (docs/design/voice-and-tone.md). No number stands for a level.
import { plural } from '../../shared/counts.ts';

export const PILOT_TEAM = {
  title: 'My team',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: "Your direct reports' KPIs this month: notes written and ratings to give.",
  card: {
    heading: 'Direct reports',
    info: 'Notes written this month, and the KPIs whose rating is open now: rated, and still to rate.',
    caption: 'Your direct reports and their KPIs',
    empty: 'You have no direct reports yet.',
    columns: { person: 'Person', notes: 'Notes written', rated: 'Rated', toRate: 'To rate' },
    /** "2 of 3": a count out of a total; with no total, a dash. */
    of: (count: number, total: number): string => (total === 0 ? '—' : `${count} of ${total}`),
    toRate: (count: number): string => (count === 0 ? '—' : String(count)),
    openFeedback: 'Self feedback asked',
  },
  failed: "Your team couldn't be loaded.",
  person: {
    title: 'Team member',
    purpose: "A report's KPIs: this month's note, and the rating to give.",
    back: { href: '/team', label: 'My team' },
    summary: 'Person summary',
    role: 'Role',
    team: 'Team',
    assigned: { you: 'Assigned by you', other: 'Assigned by their manager', table: 'KPIs assigned by their manager' },
    own: { heading: 'Their own', note: "They count for them, but they aren't what they are judged on.", table: 'Their own KPIs' },
    emptyAssigned: 'No KPI has been assigned yet.',
    emptyOwn: 'They have not added a KPI of their own.',
    assign: 'Assign a KPI',
    noValue: '—',
    failed: "This person's KPIs couldn't be loaded.",
    kpiCount: (count: number): string => plural(count, 'KPI', 'KPIs'),
  },
} as const;
