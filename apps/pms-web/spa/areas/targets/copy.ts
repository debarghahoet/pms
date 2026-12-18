// The targets area's words: every string it shows. Plain words, sentence case. Values and dates are formatted by model.ts and
// spa/format.ts, so a function here takes them already formatted.
import { WS_TARGET_MAX_SUBJECTS } from '@pms/contracts/api';
import { plural, pointsWord } from '../../shared/counts.ts';
import { type PeriodState, periodLine } from '../../shared/period.ts';

export const TARGETS = {
  title: 'Targets',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: (team: boolean, archived: boolean): string =>
    archived
      ? team
        ? "Your team's archived targets."
        : 'Your archived targets.'
      : team
        ? 'Set targets for your team and see who is on pace.'
        : 'Enter your progress on each target and see which are on pace.',
  views: { label: 'Target views', mine: 'My targets', team: 'Team targets' },
  failed: "Targets couldn't be loaded.",
  tryAgain: 'Try again',

  /** The primary action in each view. */
  addEntry: 'Add entry',
  setTarget: 'Set target',

  /** Which targets: the live ones, or those archived. The period is the picker's. */
  scope: {
    label: 'Show',
    current: 'Active',
    archived: 'Archived',
  },
  /** The quarter picker: "Q4 2026". */
  period: { label: 'Quarter', name: (key: string): string => `Q${key.slice(6)} ${key.slice(0, 4)}` },
  periodPicker: {
    previous: 'Previous quarter',
    next: 'Next quarter',
    earliest: 'This is the earliest quarter',
    latest: 'This is the latest quarter',
    current: (label: string): string => `Current (${label})`,
    search: 'Search quarters',
    noMatches: 'No matches',
    none: 'No quarters',
  },
  filters: {
    label: 'Target filters',
    pace: 'Status',
    allPaces: 'All targets',
    onTrack: 'On track',
    behind: 'Behind pace',
    due: 'Entry due',
    department: 'Department',
    allDepartments: 'All departments',
    /** The department list's search field and its empty answer (a long list gets one). */
    departmentSearch: { search: 'Find department', noMatches: 'No departments match' },
  },
  truncated: 'Only the first targets are shown. Narrow the list with the filters above.',
  noMatch: { message: 'No targets match these filters.', action: 'Clear filters' },

  tiles: {
    onTrack: 'On track',
    behind: 'Behind pace',
    due: 'Entry due',
    average: 'Average achievement',
    /** The average counts each target up to 100%, so one at 105% adds 100: said in the tile's info tooltip, as My team says it. */
    averageInfo: 'The average achievement of the targets listed, each counted up to 100%.',
    /** "of 6" after a count; undefined when the total is 0 (a count out of nothing shows the count alone). */
    ofTotal: (total: number): string | undefined => (total > 0 ? `of ${total}` : undefined),
    /** The figure of an average over no targets. Its line is `noTargets`. */
    noFigure: '—',
    showOnTrack: 'Show targets on track',
    showBehind: 'Show targets behind pace',
    showDue: 'Show targets due for an entry',
    showAll: 'Show all targets',
    /** After a change in a percentage: "+4 pts", "+1 pt": the unit takes the change. */
    points: pointsWord,
    percentUnit: '%',
    vsPace: (elapsed: number): string => `vs ${elapsed}% pace`,
    /** The line under an average over no targets: the running quarter's own words, else the quarter's name. */
    noTargets: (state: PeriodState, name: string): string => (state === 'current' ? 'No targets this quarter yet.' : `No targets in ${name}.`),
  },

  pace: { ahead: 'Ahead', on_pace: 'On pace', behind: 'Behind', notStarted: 'Not started' },
  entryDue: 'Entry due',
  card: {
    achievement: 'Achievement',
    /** The one bar's words for assistive technology: the achievement and where the pace tick stands. */
    paceText: (achieved: number, elapsed: number) => `${achieved}%, pace ${elapsed}% of the period`,
    paceEnded: (achieved: number) => `${achieved}%, period ended`,
    noEntries: 'No entries yet',
    /** A target whose period is over takes no more: it says what was. */
    noEntriesEnded: 'No entries were made',
    of: (target: string) => `of ${target}`,
    trend: (metric: string) => `${metric}: recent entries`,
    lastEntry: (date: string) => `Last entry ${date}`,
    period: (label: string, range: string) => `${label} · ${range}`,
    addEntryFor: (metric: string) => `Add entry for ${metric}`,
  },
  direction: { higher: 'Higher is better', lower: 'Lower is better' },
  aggregation: { sum: 'Sum of entries', latest: 'Latest entry', average: 'Average of entries' },
  cadence: { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' },
  unit: { number: 'Number', currency: 'Currency (INR)', percent: 'Percent' },

  mine: {
    /** An empty list is one plain sentence (the header already offers the action, where there is one). */
    empty: {
      /** The quarter chosen: a closed one says what was, one ahead what is still to come; each names it. */
      current: (state: PeriodState, name: string): string =>
        periodLine(state, name, { current: 'No targets are set for you yet.', past: (q) => `No targets were set for you in ${q}.`, future: (q) => `No targets are set for you in ${q} yet.` }),
      teamAction: 'Open team targets',
      past: 'No past targets.',
      archived: (state: PeriodState, name: string): string => (state === 'current' ? 'No archived targets.' : `No archived targets in ${name}.`),
    },
  },
  team: {
    heading: 'Targets by person',
    caption: 'Targets of your team',
    columns: { person: 'Person', target: 'Target', achievement: 'Achievement', status: 'Status', actual: 'Actual and target', last: 'Last entry', actions: 'Actions' },
    rowActions: 'Actions',
    /** A row's menu, named by whose target it is, so the rows' menus are told apart. Begins with `rowActions`. */
    rowActionsLabel: (person: string, metric: string) => `Actions: ${person}, ${metric}`,
    noEntries: '—',
    empty: {
      current: (state: PeriodState, name: string): string =>
        periodLine(state, name, { current: 'No team targets yet.', past: (q) => `No team targets were set in ${q}.`, future: (q) => `No team targets are set for ${q} yet.` }),
      past: 'No past team targets.',
      archived: (state: PeriodState, name: string): string => (state === 'current' ? 'No archived team targets.' : `No archived team targets in ${name}.`),
    },
  },
  menu: { addEntry: 'Add entry', edit: 'Edit target', archive: 'Archive target' },
  viewOnly: "You're viewing as someone else. Nothing can be changed.",

  entry: {
    title: 'Add entry',
    /** Names a target by its metric and period: under the entry form's title and in its list of targets. */
    description: (metric: string, period: string) => `${metric} · ${period}`,
    target: 'Target',
    date: 'Date (IST)',
    dateRange: (from: string, to: string) => `Between ${from} and ${to}. An entry for a date that already has one replaces it.`,
    value: 'Value',
    valueUnit: { number: '', currency: 'INR', percent: '%' },
    requiredNote: 'All fields are required except the note.',
    note: 'Note (optional)',
    noteHelp: 'Up to 500 characters.',
    save: 'Add entry',
    saving: 'Adding…',
    cancel: 'Cancel',
    saved: 'Entry added',
    replaced: 'Entry updated',
    errors: {
      value: 'Enter a value, zero or more.',
      date: 'Pick a date inside the period, no later than today.',
      note: 'Keep the note to 500 characters.',
      target: 'Choose a target.',
    },
  },

  form: {
    createTitle: 'Set a target',
    createDescription: 'The same target is set for each person you choose. Each person gets their own entries.',
    editTitle: 'Edit target',
    editDescription: 'Changes apply to this person only. Entries already added are kept.',
    people: 'People',
    /** The people field's guidance: it is required, and says so in words, since a group of ticks cannot carry `aria-required`. */
    /** Said once above a form's fields: the kit's `isRequired` is for assistive technology only, so the words say it too. */
    allRequired: 'Every field is required unless it says optional.',
    peopleHelp: (max: number, count: number) => `Required. Choose up to ${max} people. ${plural(count, 'person', 'people')} chosen.`,
    search: 'Search people',
    selected: (count: number) => `${plural(count, 'person', 'people')} chosen`,
    noPeople: 'There is nobody you can set a target for yet.',
    noMatch: 'No people match that search.',
    metric: 'Metric',
    metricHelp: 'What is measured, such as leads generated or ad spend.',
    unit: 'Unit',
    direction: 'Which is better',
    aggregation: 'Entries are combined as',
    cadence: 'Entries are due',
    target: 'Target value',
    period: 'Period',
    periodLabel: 'Period name',
    periodFrom: 'Starts on',
    periodTo: 'Ends on',
    periodRange: 'Up to 400 days.',
    goal: 'Goal (optional)',
    goalHelp: "Its achievement, up to 100%, becomes part of this goal's progress.",
    noGoal: 'No goal',
    goalLoading: 'Loading goals…',
    goalNone: 'No goals fit these people and dates.',
    /** What a choice's second line names: its level. A department goal names the department. */
    goalLevel: { company: 'Company', individual: 'Personal' },
    summaryGoal: 'Counts toward',
    periods: { month: 'This month', nextMonth: 'Next month', quarter: 'This quarter', custom: 'Custom dates' },
    next: 'Next',
    back: 'Back',
    /** Why Back does nothing on the first step: read after the disabled button, never a silent one. */
    firstStep: 'This is the first step',
    stepsLabel: 'Steps of setting a target',
    stepOf: (step: number, total: number): string => `Step ${step} of ${total}`,
    steps: { who: 'Who', what: 'What', when: 'When and how' },
    summary: { people: 'People', target: 'Target', better: 'Counted as', period: 'Period' },
    summaryTarget: (metric: string, value: string) => `${metric}: ${value}`,
    summaryCounted: (direction: string, aggregation: string, cadence: string) => `${direction} · ${aggregation} · ${cadence}`,
    summaryPeriod: (label: string, range: string) => `${label}, ${range}`,
    create: 'Set target',
    creating: 'Setting…',
    save: 'Save changes',
    saving: 'Saving…',
    cancel: 'Cancel',
    created: (count: number) => (count === 1 ? 'Target set' : `Target set for ${count} people`),
    saved: 'Target updated',
    errors: {
      people: `Choose at least one person, and no more than ${WS_TARGET_MAX_SUBJECTS}.`,
      exists: 'Someone you chose already has a target with this metric and period. Change the metric or the period, or choose different people.',
      metric: 'Enter what is measured, up to 120 characters.',
      target: 'Enter a target above zero.',
      label: 'Name the period, up to 40 characters.',
      dates: "Pick the first and last day. The last day can't be before the first. The period can be at most 400 days, and it must still cover every entry already added.",
      existsEdit: 'This person already has another target with this metric and period. Change the metric or the period.',
      /** One sentence for each reason the server refuses a goal (its `details.code`). */
      goal: {
        goal_unknown: "This goal isn't available. Choose another goal, or none.",
        goal_not_active: 'This goal is no longer active. Choose another goal, or none.',
        goal_period: "This goal's quarter doesn't overlap the target's dates. Choose another goal, or change the dates.",
        goal_not_theirs: "The people you chose don't all work toward this goal. Choose a company goal, their department's, or their own.",
        other: "This goal can't be used. Choose another goal, or none.",
      },
    },
  },

  details: {
    title: 'Target details',
    close: 'Close',
    failed: "This target couldn't be loaded.",
    missing: "This target isn't available. It may have been removed, or it may belong to someone you don't manage.",
    period: 'Period',
    target: 'Target',
    direction: 'Which is better',
    aggregation: 'Entries combined as',
    cadence: 'Entries due',
    setBy: 'Set by',
    countsToward: 'Counts toward',
    entries: 'Entries',
    entriesCaption: 'Entries for this target',
    entryDate: 'Date',
    entryValue: 'Value',
    entryNote: 'Note',
    entryBy: 'Entered by',
    entriesEmpty: 'No entries yet.',
    entriesEmptyEnded: 'No entries were made.',
    changes: 'Changes',
    changesLabel: 'Changes to this target',
    changeMeta: (who: string, when: string) => `${who} · ${when}`,
    changesEmpty: 'No changes yet.',
    edit: 'Edit target',
    archive: 'Archive target',
  },

  archive: {
    title: (metric: string) => `Archive “${metric}”?`,
    body: 'The target leaves the current and past lists and takes no more entries. Its entries are kept, and it stays under Archived.',
    keep: 'Keep target',
    confirm: 'Archive target',
    archiving: 'Archiving…',
    done: 'Target archived',
  },
} as const;
