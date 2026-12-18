// My KPIs' words (docs/design/voice-and-tone.md). The foundation has the title and the purpose line only; the KPI slice adds the rest.
export const KPIS = {
  title: 'My KPIs',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: "What you're working on, and how this month is going.",
  empty: { title: 'No KPIs yet' },
} as const;
