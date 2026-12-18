// My team's words in the pilot: a manager's direct reports and their KPIs (docs/design/voice-and-tone.md).
export const PILOT_TEAM = {
  title: 'My team',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: "Your direct reports' KPIs this month: notes written and ratings to give.",
  empty: { title: 'No direct reports yet' },
  person: {
    title: 'Team member',
    purpose: "A report's KPIs: this month, and the months before.",
    empty: { title: 'No KPIs yet' },
    back: { href: '/team', label: 'My team' },
  },
} as const;
