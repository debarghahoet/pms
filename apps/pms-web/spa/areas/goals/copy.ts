// The goals area's words: objectives and key results. Plain words, sentence case. A person is never named here, only
// by role in tests.
import { plural, pointsWord } from '../../shared/counts.ts';
import { type PeriodState, periodLine } from '../../shared/period.ts';

/** A tab's empty line: "this quarter yet" for the running quarter, the quarter's name and "yet" for one ahead (goals can be set ahead), the past words for a closed one. */
const goalsLine = (state: PeriodState, period: string, now: string, ahead: string, past: string): string => periodLine(state, period, { current: now, past: () => past, future: () => ahead });

export const GOALS = {
  title: 'Goals',
  /** What each view is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: {
    mine: 'Your goals this quarter. Keep their progress up to date.',
    drafts: 'Goals you are still writing. Send them for approval when they are ready.',
    team: "Your team's goals this quarter, and the ones waiting for your approval.",
    department: "Your department's goals this quarter. See how they are doing.",
    company: "The company's goals this quarter, and how they are doing.",
    alignment: 'How goals line up, from the company down to each person.',
  } as const satisfies Record<GoalsView, string>,
  newGoal: 'New goal',
  /** The list couldn't be read and there is nothing from an earlier read. */
  failed: "Your goals couldn't be loaded.",
  tabs: { label: 'Goal views', mine: 'My goals', drafts: 'Drafts', team: 'Team', department: 'Department', company: 'Company', alignment: 'Alignment' },
  filters: { label: 'Goal filters', period: 'Quarter', status: 'Status', allStatuses: 'All statuses' },
  /** The quarter by week, under the figures. */
  chart: {
    title: (figure: string): string => `${figure} by week`,
    more: 'More for the weekly chart',
    open: 'Open alignment',
    weekOf: (day: string): string => `Week ending ${day}`,
    /** A closed quarter says what was, naming it; the running one and one ahead say when the line will show. */
    empty: (state: PeriodState, name: string): string =>
      periodLine(state, name, {
        current: 'Weekly progress shows up after the first goal update.',
        past: (q) => `No goal progress was recorded in ${q}.`,
        future: (q) => `Weekly progress for ${q} shows up after the first goal update.`,
      }),
    /** A value on the y axis: "60%". */
    percent: (value: number): string => `${Math.round(value)}%`,
    count: (value: number): string => `${Math.round(value)}`,
  },
  table: {
    heading: { mine: 'Goals', drafts: 'Drafts', team: 'Team goals', department: 'Department goals', company: 'Company goals', alignment: 'Goal tree' } as const,
    more: 'More for the goals list',
    download: 'Download CSV',
    level: 'Level',
    file: (view: string, period: string): string => `goals-${view}-${period}.csv`,
    weight: (total: number): string => `Weight of your own goals: ${total} of 100`,
  },
  levels: { company: 'Company', department: 'Department', individual: 'Individual' },
  statuses: { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' },
  /** The goal's state as a chip; a draft says where it is in approval. */
  states: {
    draft: 'Draft',
    submitted: 'Waiting for approval',
    returned: 'Returned',
    active: 'Active',
    closed: 'Closed',
    cancelled: 'Cancelled',
  },
  metrics: { number: 'Number', percent: 'Percent', currency: 'Currency (INR)', boolean: 'Yes or no milestone' },
  /** A figure that is a word or has no value: a milestone's two states, and a dash for nothing. */
  values: { done: 'Done', notDone: 'Not done', none: '—', percent: (n: number): string => `${n}%` },
  /** The units a percent and a currency key result carry. */
  units: { percent: '%', currency: 'INR' },
  /** One line of two facts, such as an owner and a date: they read apart by the dot. */
  meta: (first: string, second: string): string => `${first} · ${second}`,
  /** A quarter as a choice: "Q4 2026 (Oct to Dec 2026)". */
  periodChoice: (quarter: string, months: string): string => `${quarter} (${months})`,
  /** A quarter: "Q4 2026", and its months. */
  period: (key: string): string => `Q${key.slice(6)} ${key.slice(0, 4)}`,
  /** The quarter picker's words. */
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
  periodMonths: (key: string): string => {
    const q = Number(key.slice(6));
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${names[(q - 1) * 3] ?? ''} to ${names[(q - 1) * 3 + 2] ?? ''} ${key.slice(0, 4)}`;
  },
  tiles: {
    average: 'Average progress',
    /** How a goal's progress is worked out, as the tile's info says it. */
    averageInfo: "A goal's progress is the average of its key results and its targets. A target counts only up to its full value. A goal with neither takes the average of the goals aligned to it.",
    onTrack: 'On track',
    atRisk: 'At risk',
    offTrack: 'Off track',
    waiting: 'Waiting for approval',
    goalsUnit: (n: number): string => (n === 1 ? 'goal' : 'goals'),
    waitingFailed: "Couldn't be read",
    reviewThem: 'Review them',
    plusOff: (n: number): string => `Plus ${n} off track`,
    weight: 'Weight assigned',
    /** "of 6" after a count; undefined when the total is 0, because a count out of nothing shows the count alone (ui-standards 4). */
    ofTotal: (total: number): string | undefined => (total > 0 ? `of ${total}` : undefined),
    /** The figure of an average over no goals, and the line that says why. */
    noFigure: '—',
    noGoals: (state: PeriodState, name: string): string => (state === 'current' ? 'No goals this quarter yet.' : `No goals in ${name}.`),
    weightText: (total: number): string => `${total} of 100`,
    share: (n: number, total: number): string => (total === 0 ? 'No goals yet' : `${Math.round((n / total) * 100)}% of goals`),
    showOnTrack: 'Show goals on track',
    showAtRisk: 'Show goals at risk',
    showOffTrack: 'Show goals off track',
    showAll: 'Show all goals',
    reviewDrafts: 'Review drafts',
    noGoalsBefore: 'No goals last quarter',
    vsLast: 'vs last quarter',
    /** After a change in a percentage: "+4 pts", "+1 pt": the unit takes the change. */
    pts: pointsWord,
    label: 'Goal figures',
    allGoals: 'All goals',
    weightLeft: (left: number): string => (left === 0 ? 'Fully assigned' : `${left}% still to assign`),
  },
  breakdown: {
    show: 'Show breakdown',
    title: 'Goals by status',
    summary: (onTrack: number, total: number): string => `${onTrack} of ${plural(total, 'goal is', 'goals are')} on track.`,
  },
  columns: { goal: 'Goal', owner: 'Owner', progress: 'Progress', status: 'Status', weight: 'Weight', updated: 'Updated', stage: 'Stage', submitted: 'Submitted', actions: 'Actions' },
  tableCaption: {
    mine: 'My goals',
    drafts: 'My draft goals',
    team: "My team's goals",
    department: 'Department goals',
    company: 'Company goals',
    approvals: 'Goals waiting for approval',
    alignment: 'Goals by alignment',
  },
  subline: {
    individual: (department: string | null): string => (department === null ? 'Individual goal' : `Individual goal · ${department}`),
    department: (name: string | null): string => (name === null ? 'Department goal' : `Department goal · ${name}`),
    company: 'Company goal',
  },
  progressLabel: (title: string): string => `Progress of ${title}`,
  truncated: 'Only the first 500 goals are shown. Narrow the quarter or the status to see the rest.',
  /** Every list's empty state: what there is none of, and the one thing to do. */
  /** What a tab says when it has no goals: one plain sentence. There is no button: the header's "New goal" is the one way to add one. */
  empty: {
    // a closed quarter says what was ("No goals were set in Q1 2025."), the running one and one ahead say what is still to come; each names the quarter
    mine: (state: PeriodState, period: string): string => goalsLine(state, period, 'No goals this quarter yet.', `No goals for ${period} yet.`, `No goals were set in ${period}.`),
    drafts: (state: PeriodState, period: string): string => (state === 'current' ? 'No drafts.' : state === 'past' ? `No drafts in ${period}.` : `No drafts for ${period} yet.`),
    team: (state: PeriodState, period: string): string => goalsLine(state, period, 'Your team has no goals this quarter yet.', `Your team has no goals for ${period} yet.`, `Your team had no goals in ${period}.`),
    department: (state: PeriodState, period: string): string => goalsLine(state, period, 'No department goals this quarter yet.', `No department goals for ${period} yet.`, `No department goals were set in ${period}.`),
    company: (state: PeriodState, period: string): string => goalsLine(state, period, 'No company goals this quarter yet.', `No company goals for ${period} yet.`, `No company goals were set in ${period}.`),
    alignment: (state: PeriodState, period: string): string => goalsLine(state, period, 'Nothing to align this quarter yet.', `Nothing to align for ${period} yet.`, `Nothing was aligned in ${period}.`),
    status: { title: 'No goals have this status.', action: 'Show all statuses' },
    /** The list is the quarter's, so another quarter's says which. */
    approvals: (state: PeriodState, period: string): string => (state === 'current' ? 'Nothing is waiting for your approval.' : `Nothing in ${period} is waiting for your approval.`),
  },
  tree: {
    label: 'Goals by alignment',
    line: (level: string, owner: string): string => `${level} · Owner: ${owner}`,
    /** The marker on a row from the fifth level down, where the indent stops growing. */
    depth: (level: number): string => `Level ${level}`,
  },
  approvals: {
    title: 'Waiting for your approval',
    failed: "The goals waiting for your approval couldn't be loaded.",
    approve: 'Approve',
    returnIt: 'Return',
    approved: 'Goal approved',
    approvedBody: 'It is active now, and its owner can post progress updates.',
    returnedToast: 'Goal returned',
    returnedBody: 'The owner can change it and submit it again.',
    returnTitle: 'Return this goal',
    returnBody: 'Say what to change. The owner sees your note and can submit the goal again.',
    returnNote: 'What should change',
    returnNoteHelp: 'Up to 500 characters.',
    returnConfirm: 'Return goal',
    returning: 'Returning…',
    needNote: 'Write what should change, so the owner knows what to fix.',
    cancel: 'Cancel',
  },
  viewOnly: "You're viewing as someone else. Nothing here can be changed.",
  /** A field over its limit: what was typed stays, and this says how far over it is. */
  tooLong: (limit: number, length: number): string => `Keep this to ${limit.toLocaleString('en-IN')} characters. It is ${(length - limit).toLocaleString('en-IN')} over.`,
  tryAgain: 'Try again',
  close: 'Close',
  cancel: 'Cancel',

  drawer: {
    fallbackTitle: 'Goal',
    /** The header's close button; the footer's is "Close", so the two have different names. */
    closeLabel: 'Close goal details',
    quarterLine: (quarter: string, from: string, to: string): string => `${quarter} (${from} to ${to})`,
    childLine: (owner: string, progress: number): string => `${owner} · ${progress}%`,
    missing: "This goal isn't available. It may have been withdrawn, or it isn't yours to see.",
    failed: "This goal couldn't be loaded.",
    owner: 'Owner',
    kind: 'Kind',
    period: 'Quarter',
    weight: 'Weight',
    weightValue: (n: number): string => `${n}% of the owner's goals`,
    weightLeft: (left: number): string => (left === 0 ? 'The owner has assigned all 100%.' : `${left}% of the owner's goals is still unassigned.`),
    createdBy: 'Created by',
    alignedTo: 'Aligned to',
    notAligned: 'Not aligned to another goal',
    description: 'Description',
    noDescription: 'No description.',
    progress: 'Progress',
    status: 'Status',
    updated: 'Last update',
    summaryLabel: 'Goal summary',
    progressText: (p: number): string => `${p}%`,
    returnedNote: (who: string, note: string): string => `${who} returned this goal: ${note}`,
    waiting: 'This goal is waiting for approval. Its owner can change it again once it is approved or returned.',
    draftNote: 'This is a draft. Only you can see it until you submit it and it is approved.',
    tabs: { label: 'About this goal', keyResults: 'Key results', updates: 'Updates', comments: 'Comments', log: 'History' },
    /** Names the trail of goals above this one, from the top. */
    chain: 'Goals this one is aligned to',
    children: { title: 'Aligned goals', none: 'Nothing is aligned to this goal yet.', add: 'Add aligned goal' },
    /** The targets that count toward this goal: each counts up to 100% of the goal's progress, with the weight of one key result. */
    targets: {
      title: 'Targets',
      note: "Each target counts toward this goal's progress, up to 100%.",
      line: (person: string, period: string): string => `${person} · ${period}`,
      percent: (n: number): string => `${n}%`,
      /** The one bar's words for assistive technology: the achievement and where the pace tick stands. */
      valueText: (achieved: number, elapsed: number): string => `${achieved}%, pace ${elapsed}% of the period`,
      /** Targets that count but are not this person's to open. */
      hidden: (count: number, others: boolean): string => `${others ? 'And ' : ''}${plural(count, 'more target', 'more targets')} you can't open ${count === 1 ? 'counts' : 'count'} toward this goal.`,
    },
  },
  actions: {
    edit: 'Edit goal',
    submit: 'Submit for approval',
    submitting: 'Submitting…',
    submitted: 'Submitted for approval',
    submittedBody: "It's waiting for approval. You'll see it under My goals once it's approved.",
    more: 'More',
    close: 'Close goal',
    reopen: 'Reopen goal',
    cancelGoal: 'Cancel goal',
    withdraw: 'Withdraw draft',
  },
  confirm: {
    keep: 'Keep goal',
    close: {
      title: (title: string): string => `Close "${title}"?`,
      body: 'A closed goal keeps its progress and history but takes no more updates. You can reopen it.',
      confirm: 'Close goal',
      done: 'Goal closed',
    },
    reopen: { done: 'Goal reopened' },
    cancel: {
      title: (title: string): string => `Cancel "${title}"?`,
      body: 'A cancelled goal leaves every list and no longer counts towards weights or progress. This can’t be undone.',
      confirm: 'Cancel goal',
      done: 'Goal cancelled',
    },
    withdraw: {
      title: (title: string): string => `Withdraw "${title}"?`,
      body: 'The draft is cancelled and leaves your list. This can’t be undone.',
      confirm: 'Withdraw draft',
      done: 'Draft withdrawn',
    },
    working: 'Working…',
    deleteComment: {
      title: 'Delete this comment?',
      body: 'It leaves the thread for everyone. This can’t be undone.',
      keep: 'Keep comment',
      confirm: 'Delete comment',
      done: 'Comment deleted',
    },
    removeKr: {
      title: (title: string): string => `Remove "${title}"?`,
      body: 'The key result leaves the goal and no longer counts towards its progress. Its earlier updates stay in the history.',
      keep: 'Keep key result',
      confirm: 'Remove key result',
      done: 'Key result removed',
    },
  },

  kr: {
    more: 'More options',
    add: 'Add key result',
    adding: 'Adding…',
    added: 'Key result added',
    saved: 'Key result saved',
    save: 'Save key result',
    saving: 'Saving…',
    editTitle: 'Edit key result',
    addTitle: 'Add a key result',
    /** One plain line; the owner and anyone who may edit get the quiet "Add key result" under it. */
    empty: { title: 'No key results yet.', cannot: "The owner hasn't added key results yet." },
    menu: 'Actions',
    /** The menu's full name on each key result's row, so the rows' menus are told apart. Begins with `menu`. */
    menuLabel: (title: string): string => `Actions: ${title}`,
    edit: 'Edit',
    remove: 'Remove',
    update: 'Update progress',
    updateLabel: (title: string): string => `Update progress: ${title}`,
    /** Who owns it, when it is due (when it is) and its weight, on one line. */
    line: (owner: string, due: string | null, weight: string): string => `Owner: ${owner}${due === null ? '' : ` · Due ${due}`} · Weight ${weight}`,
    metricIs: (metric: string): string => `How it is measured: ${metric}`,
    noUpdate: 'No update yet',
    updatedOn: (date: string): string => `Updated ${date}`,
    valueText: (current: string, target: string): string => `${current} of ${target}`,
    fields: {
      title: 'Key result',
      titleHelp: 'What will be true when it is met, for example "Cut invoice errors to 20 a month".',
      metric: 'How it is measured',
      unit: 'Unit',
      unitHelp: 'What the number counts, for example "invoices". Optional.',
      start: 'Start value',
      target: 'Target value',
      weight: 'Weight',
      weightHelp: '1 counts the same as every other key result. 2 counts double.',
      owner: 'Owner',
      due: 'Due date',
      dueHelp: 'Optional. In IST.',
    },
    errors: {
      title: 'Enter a title for the key result.',
      target: 'Set a target that differs from the start.',
      weight: 'Enter a weight above 0.',
      owner: 'Choose who owns it.',
    },
    milestone: 'A yes or no milestone has a start of "not done" and a target of "done".',
  },
  update: {
    title: 'Update progress',
    save: 'Post update',
    saving: 'Posting…',
    done: 'Progress updated',
    currentValue: 'New value',
    milestoneDone: 'Done',
    doneHelp: 'Tick when the milestone is complete.',
    status: 'How is it going?',
    note: 'Note',
    noteHelp: 'Optional. Say what changed or what is blocking it.',
    last: (value: string, target: string): string => `Now ${value}, target ${target}.`,
    errors: { value: 'Enter the new value.' },
  },
  updates: {
    empty: 'No updates yet.',
    label: 'Progress updates',
    entry: (title: string, value: string, status: string): string => `${title}: ${value} · ${status}`,
    failed: "The updates couldn't be loaded.",
  },
  comments: {
    label: 'Comments',
    empty: 'No comments yet.',
    field: 'Add a comment',
    post: 'Post comment',
    posting: 'Posting…',
    posted: 'Comment posted',
    delete: 'Delete',
    /** Names a thread's delete button for a screen reader; null is the person's own comment. */
    deleteLabel: (author: string | null): string => (author === null ? 'Delete your comment' : `Delete comment by ${author}`),
    failed: "The comments couldn't be loaded.",
    you: 'You',
  },
  log: {
    label: 'Change log',
    empty: 'No changes yet.',
    failed: "The change log couldn't be loaded.",
  },

  form: {
    more: 'More options',
    createTitle: 'New goal',
    create: 'Create goal',
    creating: 'Creating…',
    save: 'Save changes',
    saving: 'Saving…',
    editTitle: 'Edit goal',
    created: 'Goal created',
    createdDraft: 'Goal saved as a draft',
    createdDraftBody: 'Submit it for approval from Drafts when you are ready.',
    createdLive: 'The goal is active now.',
    saved: 'Goal saved',
    level: 'Level',
    titleField: 'Goal',
    titleHelp: 'One outcome, in plain words, for example "Move billing to the new service".',
    description: 'Description',
    descriptionHelp: 'Optional. Why it matters and how you will know.',
    period: 'Quarter',
    periodFollows: 'The quarter follows the goal it aligns to.',
    department: 'Department',
    owner: 'Owner',
    ownerHelp: 'Who owns the goal. A goal you set for someone is active at once.',
    parent: 'Aligns to',
    parentHelp: 'The goal this one is aligned to, in any team. Optional. Search by goal or by owner.',
    noParent: 'Not aligned to another goal',
    /** A goal as a choice to align to: its title and its owner, which a search matches. */
    parentChoice: (title: string, owner: string): string => `${title} · ${owner}`,
    /** The line under it: which group it is in, its level, and its team. */
    parentLine: (group: string, level: string, team: string | null): string => (team === null ? `${group} · ${level}` : `${group} · ${level} · ${team}`),
    /** The groups the choices come in, first to last. */
    parentGroups: { manager: 'From your manager’s goals', department: 'Your department’s goals', company: 'Company goals', other: 'Other teams' },
    parentNone: 'No goal matches',
    parentLoading: 'Loading goals…',
    weight: 'Weight',
    weightHelp: (left: number | null): string => (left === null ? 'A whole percent of the owner’s goals in the quarter.' : `A whole percent. ${left}% is still unassigned.`),
    status: 'Status',
    errors: {
      title: 'Enter a title for the goal.',
      department: 'Choose a department.',
      owner: 'Choose who owns the goal.',
      weight: 'The weights would add up to more than 100. Lower this one.',
      parent: 'That goal can’t be used here. Pick another, or none.',
    },
    levelNote: {
      individual: 'You own it, and it waits for approval before it is active.',
      individualFor: 'It is active as soon as you create it.',
      department: 'Department goals need no approval.',
      company: 'Company goals need no approval.',
    },
  },
} as const;

export type GoalsView = 'mine' | 'drafts' | 'team' | 'department' | 'company' | 'alignment';
