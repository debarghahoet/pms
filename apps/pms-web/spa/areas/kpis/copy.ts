// My KPIs' words and the words the KPI drawers share with the report's page (docs/design/voice-and-tone.md). No number is ever shown for
// a level (the manager's rating only): the labels come from the contracts' PILOT_LEVELS. A KPI's period is "Monthly", "Quarterly", "Half-yearly" or "Yearly"; its check-ins are "Monthly", "Every 2 months" or "Quarterly".
import { PILOT_CHECKIN_LABELS, PILOT_PERIOD_LABELS, type PilotCheckinKind, type PilotPeriodKind, periodLabel } from '@pms/contracts/api';
import { plural } from '../../shared/counts.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/** "December 2026" for `2026-12`. */
export const monthLabel = (month: string): string => periodLabel(month);

/** "December" for `2026-12`: the month alone, for a switch between two months. */
export const monthName = (month: string): string => MONTHS[Number(month.split('-')[1]) - 1] ?? month;

/** "Monthly", "Quarterly"… for a period kind. */
export const periodWord = (period: PilotPeriodKind): string => PILOT_PERIOD_LABELS[period];

/** "Monthly", "Every 2 months", "Quarterly" for a check-in cadence. */
export const checkinWord = (checkin: PilotCheckinKind): string => PILOT_CHECKIN_LABELS[checkin];

/** "Q4 2026", "December 2026"… for a period id: the wording of the rating drawer's "Rate Q4 2026". */
export const periodName = periodLabel;

/** The same, with a month shortened for a table's cell: "Nov 2026", "Q3 2026". */
export const periodShort = (periodId: string): string => (/^\d{4}-\d\d$/.test(periodId) ? `${MONTHS[Number(periodId.slice(5)) - 1]?.slice(0, 3) ?? periodId} ${periodId.slice(0, 4)}` : periodLabel(periodId));

export const KPIS = {
  title: 'My KPIs',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: "What you're working on, and how this month is going.",
  add: 'Add my own KPI',
  sections: {
    assigned: { title: 'From your manager', info: 'KPIs your manager gave you. They rate each one at the end of its period.' },
    own: { title: 'My own', note: "These count for you, but they aren't what you're judged on." },
  },
  /** The KPIs table, for a person: one column for each thing to do. */
  columns: {
    kpi: 'KPI',
    period: 'Period',
    checkin: 'Your check-in',
    rating: 'Latest rating',
    reportCheckin: 'Check-in',
    reportRating: 'Your rating',
  },
  table: {
    assigned: 'KPIs from your manager',
    own: 'Your own KPIs',
    /** The check-in cell: for the person, what is to write; for the manager, what is not written yet. Between due months, nothing is asked. */
    checkin: { written: 'Written', toWrite: 'To write', closed: 'Closed', notWritten: 'Not written', notDue: 'Not due yet' },
    rating: { none: 'Not rated yet', notYet: 'Not due yet', toRate: (period: string): string => `To rate · ${period}`, periodAfter: (period: string): string => ` · ${period}` },
  },
  emptyAssigned: 'Your manager has not given you a KPI yet.',
  emptyOwn: 'You have not added a KPI of your own.',
  /** With no KPI at all: what a KPI is, since there is nothing to show yet. */
  empty: {
    title: 'No KPIs yet. A KPI is something you work on, written in words. Your manager can give you some, and you can add your own.',
  },
  failed: "Your KPIs couldn't be loaded.",
} as const;

/** The drawer a KPI opens in, for the person, their manager and anyone else who may see it. */
export const KPI_DRAWER = {
  assignedBy: (name: string): string => `Assigned by ${name}`,
  own: 'Added by you',
  ownOf: (name: string): string => `Added by ${name}`,
  period: (period: PilotPeriodKind): string => `Period: ${periodWord(period)}`,
  closed: 'Closed',
  noDescription: 'No description.',
  descriptionHeading: 'Description',
  monthSwitch: 'Month',
  periodSwitch: 'Period to rate',
  close: 'Close',
  /** The person's check-in for a block of months (one month for a monthly cadence). */
  note: {
    heading: (block: string): string => `Your check-in for ${block}`,
    state: { toWrite: 'To write', written: 'Written', notDue: 'Not due yet. One written now still counts.' },
    comment: 'What happened',
    commentHelp: 'What you did on this KPI, and what is next. Your manager, the people above them and HR admins can read this.',
    save: 'Save check-in',
    saving: 'Saving…',
    saved: 'Check-in saved',
    missing: 'Write a check-in of up to 2,000 characters.',
    lockedClosed: 'This KPI is closed, so its check-ins can no longer be changed.',
  },
  /** The manager's rating for a period. */
  rating: {
    heading: (period: string): string => `Rate ${periodName(period)}`,
    theirNote: (name: string, block: string): string => `${name}'s check-in for ${block}`,
    noNote: 'No check-in written yet.',
    comment: 'Your comment',
    commentHelp: 'Optional. They see it as soon as you save. The people above you and HR admins can read it too.',
    level: 'Your rating',
    save: 'Save rating',
    saving: 'Saving…',
    saved: 'Rating saved',
    missingLevel: 'Choose a rating.',
    notOpen: 'Ratings open in the last month of the period, and stay open to the end of the month after.',
  },
  history: {
    heading: 'History',
    none: 'Nothing has been written for this KPI yet.',
    noteBy: (name: string): string => `${name}'s check-in`,
    yourNote: 'Your check-in',
    rating: (period: string, name: string): string => `${periodName(period)} rating by ${name}`,
    notWritten: 'No check-in',
    cadence: (checkin: PilotCheckinKind): string => `Check-ins: ${checkinWord(checkin)}`,
  },
  edit: 'Edit KPI',
  failed: "This KPI couldn't be loaded.",
} as const;

/** The form that adds or edits a KPI. */
export const KPI_FORM = {
  addOwnTitle: 'Add my own KPI',
  addOwnHelp: 'Something you work on that you want to keep track of. Your manager, the people above them and HR admins can read it. You are not judged on it.',
  assignTitle: (name: string): string => `Assign a KPI to ${name}`,
  assignHelp: 'Write it in words, with no numbers or targets. They write check-ins on it, and you rate it each period. They, the people above you and HR admins can read it.',
  editTitle: 'Edit KPI',
  editHelp: 'The title, the description, the period and the check-ins. What was written before stays as it is. The person it is for, their managers and HR admins can read it.',
  title: 'Title',
  titleHelp: 'One line, up to 120 characters.',
  description: 'Description',
  descriptionHelp: 'Optional. What it covers and what good looks like.',
  period: 'Period',
  periodHelp: 'How often it is rated. The default is the team\'s.',
  checkin: 'Check-ins',
  checkinHelp: 'How often a check-in is written. The default is the team\'s.',
  add: 'Add KPI',
  adding: 'Adding…',
  assign: 'Assign KPI',
  assigning: 'Assigning…',
  save: 'Save changes',
  saving: 'Saving…',
  closeKpi: 'Close KPI',
  closing: 'Closing…',
  reopen: 'Reopen KPI',
  reopening: 'Reopening…',
  remove: 'Delete KPI',
  cancel: 'Cancel',
  errors: { title: 'Enter a title of up to 120 characters.' },
  added: 'KPI added',
  assigned: (name: string): string => `KPI assigned to ${name}`,
  saved: 'KPI saved',
  closed: 'KPI closed',
  reopened: 'KPI reopened',
  deleted: 'KPI deleted',
  stale: 'Someone changed this KPI first. Close this and open it again to see the latest.',
  limit: 'This person already has the most KPIs a person can have. Close or delete one first.',
  /** Delete's question: the consequence, then the choice. */
  confirmDelete: { title: 'Delete this KPI?', body: 'It has no check-ins or ratings yet. Deleting it cannot be undone.', keep: 'Keep', confirm: 'Delete', working: 'Deleting…' },
  /** A KPI with entries cannot be deleted; close it to keep the history. */
  cannotDelete: 'A KPI with check-ins or ratings cannot be deleted. Close it to keep its history.',
} as const;

/** How many KPIs, for a line that counts them. */
export const kpiCount = (count: number): string => plural(count, 'KPI', 'KPIs');
