// The check-in screens' words (09 SCR-04, SCR-05, §3.5, §3.6, §3.7, §9.2, §9.5; 12 CMP-21, 32, 39, 40, 49, 50).
// Strings marked *(proposal)* have no text in 09 yet; the build lead settles them with AG-01.
import type { AMEND_REASONS, VISIBLE_TO_RELATIONS } from '@pms/contracts/api';
import { plural } from '../../shared/counts.ts';

type Relation = (typeof VISIBLE_TO_RELATIONS)[number];
type AmendReason = Exclude<(typeof AMEND_REASONS)[number], 'returned'>;

/** The record's name in titles. The document title has no person's name in it *(proposal)*: tab titles and history aren't the app's to share. */
export const CHECKIN = 'Check-in';
/** What the record screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
export const CHECKIN_PURPOSE = 'What was covered in this check-in, and who has seen it.';

export const EDITOR = {
  /** The step list's words, for the form shown a part at a time. */
  steps: {
    position: (current: number, total: number): string => `Part ${current} of ${total}`,
    previous: 'Previous',
    next: 'Next',
    first: 'This is the first part',
    done: 'done',
  },
  /** One line, so the drawer's first part fits a phone. The programme is not repeated: the task that opened the drawer names it. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the signature stays: callers pass the programme
  title: (subject: string, _programme: string) => `Check-in with ${subject}`,
  back: { href: '/tasks', label: 'My tasks' },
  /** 09 SCR-04 "Delegated": the attribution preview. */
  onBehalfOf: (author: string, manager: string) => `Will be recorded as by ${author} on behalf of ${manager}`,
  dateLabel: (label: string) => `${label} (IST)`,
  /** For a form without a date question: `recordOn` is still the date held (08 §7.4). */
  defaultDateLabel: 'Date held',
  /** DateInput's range needs its words (12 CMP-09). Only "today" is known: the window's opening isn't in the contract yet *(proposal)*. */
  dateDescription: 'Today or earlier.',
  /** "Pointer 1 of 3" (09 SCR-04); the ones past the minimum are optional (09 M-02). */
  pointerLabel: (n: number, max: number, optional: boolean) => `Pointer ${n} of ${max}${optional ? ' (optional)' : ''}`,
  /** UX-23's guidance, under the first pointer (09 SCR-04 microcopy). */
  pointerGuidance: 'One specific thing, in a sentence.',
  /** 09 §9.4: always shown. */
  count: (used: number, max: number) => `${used} of ${max} characters`,
  /** The step list's names for the parts that have no question of their own. */
  datePart: 'Date',
  concernAndDatePart: 'Concern and date',
  stepsLabel: 'Parts of this check-in',
  carriedHeading: 'Actions carried forward',
  /** 09's "No earlier check-ins or open actions" claims what the record doesn't say, so *(proposal)*. */
  noneCarried: 'No open action items from earlier check-ins.',
  itemChoices: { done: 'Done', open: 'Keep open', dropped: 'Drop' },
  itemDue: (owner: string, due: string | null) => (due ? `${owner} · due ${due}` : `${owner} · no date`),
  newHeading: 'New action items',
  addItem: 'Add action item',
  /** Why "Add action item" is held: the form's `maxItems` (13). *(proposal)* */
  itemsFull: (max: number) => `Up to ${max} new action items.`,
  /** *(proposal)* */
  newItemLegend: (n: number) => `New action item ${n}`,
  itemText: 'Action item',
  itemOwner: 'Owner',
  itemDueLabel: 'Due date (IST)',
  itemDueDescription: 'Optional.',
  removeItem: (n: number) => `Remove new action item ${n}`,
  concernHelp:
    "Choose Yes if something needs to change. It's recorded as a concern from this conversation, and it's kept on the record if a rating later falls below 3.",
  concernNo: 'No',
  concernYes: 'Yes',
  concernNote: 'What needs to change, and by when?',
  /** Verb + object: who will see it is the muted line at the top of the drawer, said once. The name stays in the signature for callers. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the signature stays: callers pass the name
  submit: (_subject: string) => 'Submit check-in',
  submitting: 'Submitting…',
  submitHint: 'Press Ctrl+Enter to submit',
  discard: 'Discard draft',
  readOnly: "The PMS is read-only for maintenance, so you can't submit now. Your draft is safe.", // *(proposal)*, from 09 §3.8
} as const;

/** The drawer a check-in is written in (over My tasks or Home): its name, and what it says when the draft can't be opened. */
export const WRITE = {
  title: 'Write a check-in',
  /** Why the footer's buttons are held while the draft is read. */
  loading: 'Loading the check-in',
  close: 'Close',
  tryAgain: 'Try again',
  /** A draft that isn't there, isn't the person's, or was discarded: it never says which *(proposal)*. */
  missing: "This draft can't be opened. It may have been discarded or moved. Check My tasks.",
  failed: "The draft couldn't be read just now.",
  /** An admin viewing as the author: a draft is private writing, and a view writes nothing *(proposal)*. */
  viewOnly: "You're viewing as someone else, which is view only. A draft is its author's private writing, so it isn't shown.",
} as const;

/** 12 CMP-22: the action bar's group. */
export const FORM_ACTIONS = 'Form actions';

/** UX-11's three, and nothing else in the status slot (11 §11.9). */
export const AUTOSAVE = {
  saving: 'Saving…',
  saved: (time: string) => `Saved ${time}`,
  failed: 'Not saved: retrying',
} as const;

/** 09 §9.5 and SCR-04's messages; those marked are *(proposal)*. */
export const MESSAGES = {
  dateMissing: 'Enter the date the check-in was held.', // *(proposal)*
  dateFuture: "The date can't be later than today.", // *(proposal)*: 09's names the window's opening, which isn't in the contract
  pointersMin: (min: number) => `Add at least ${plural(min, 'pointer', 'pointers')}.`,
  pointerLong: (max: number) => `Keep each pointer to one line (${max} characters).`,
  answerMissing: 'Answer this question.', // *(proposal)*
  textLong: (max: number) => `Keep this to ${max} characters.`, // *(proposal)*
  concernMissing: 'Say what needs to change, and by when.',
  concernLong: (max: number) => `Keep it to one line (${max} characters).`, // *(proposal)*
  itemLong: (max: number) => `Keep each action item to ${max} characters.`, // *(proposal)*
  reasonMissing: "Say why you're changing a shared record.",
  noteLong: (max: number) => `Keep the note to ${max} characters.`, // *(proposal)*
} as const;

/** CMP-21's heading *(proposal in 12)*. */
export const ERROR_SUMMARY = "There's a problem";

/** Server-only outcomes, in dialogs (11 §11.10, D97). */
export const DIALOGS = {
  conflict: {
    title: 'This draft changed in another tab', // *(proposal)*
    body: (time: string) => `This draft was saved from another tab at ${time}.`,
    load: 'Load that version',
    keep: 'Keep this one',
  },
  /** 09 §9.5 names the closing date, which the answer doesn't carry yet. */
  windowClosed: {
    title: "This check-in's window has closed", // *(proposal)*
    body: 'Ask HR to reopen it if it still needs recording.',
    close: 'Back to the check-in', // *(proposal)*
  },
  /**
   * The date held is before the window opened: only the API knows the opening (AG-06's `out_of_window`), so it's
   * refused, not checked (09 §9.5 names the date, which the record doesn't carry yet). *(proposal)*
   */
  dateOutside: {
    title: "The date held is before this check-in's window", // *(proposal)*
    body: 'Choose a later date, no later than today.', // *(proposal)*
    close: 'Back to the check-in', // *(proposal)*
  },
  /** A refusal the client didn't predict: the client and server rules have drifted (11 §11.10). */
  refused: {
    title: "The check-in wasn't accepted", // *(proposal)*
    body: 'Something changed since you opened this page. Nothing you wrote is lost.', // *(proposal)*, after UX-13
    close: 'Back to the check-in', // *(proposal)*
  },
  discard: {
    title: 'Discard this draft?',
    body: "What you've written for this check-in will be deleted. The check-in stays in your tasks.", // *(proposal)*
    keep: 'Keep the draft',
    discard: 'Discard draft',
    pending: 'Discarding…',
  },
} as const;

/** SCR-04's states where the editor won't open (09 SCR-04 "Waived"; 09 §9.5 "Window closed"). */
export const CLOSED = {
  waived: { title: 'This check-in was waived', body: "It doesn't need doing." }, // body from 09 §3.7, *(proposal)*
  window: { title: "This check-in's window has closed", body: 'Ask HR to reopen it if it still needs recording.' },
  other: { title: "This check-in can't be opened now", body: 'It may have been completed or moved. Check My tasks.' }, // *(proposal)*
  /** An admin viewing as the person: starting a check-in writes, and a view is read only *(proposal)*. */
  viewOnly: { title: "A check-in can't be started while viewing", body: "You're viewing as someone else, which is view only. Starting a check-in makes a change." },
} as const;

export const RECORD = {
  title: (date: string) => `Check-in · ${date}`,
  titleFor: (subject: string, date: string) => `Check-in with ${subject} · ${date}`,
  backSubject: { href: '/home', label: 'Home' },
  backOther: { href: '/tasks', label: 'My tasks' },
  by: (author: string) => `by ${author}`,
  byOnBehalf: (author: string, manager: string) => `by ${author} on behalf of ${manager}`,
  version: (seq: number) => `version ${seq}`,
  /** 12 CMP-32 `locked`. */
  locked: (at: string) => `Submitted ${at}. It's locked.`,
  lockedAmend: "To correct it, choose Amend. You'll need to give a reason.",
  amend: 'Amend',
  heading: 'Check-in',
  summary: 'Check-in summary',
  held: 'Held on',
  writtenBy: 'Written by',
  versionLabel: 'Version',
  concernLabel: 'Concern raised',
  concernNote: 'About the concern',
  ackLabel: 'Acknowledgement',
  ackDone: 'Acknowledged',
  ackWaiting: 'Waiting',
  yes: 'Yes',
  no: 'No',
  pointers: 'Pointers',
  actions: 'Action items',
  noActions: 'No action items.', // *(proposal)*
  concern: (raised: boolean) => `Concern raised: ${raised ? 'Yes' : 'No'}`,
  notAnswered: 'Not answered', // 12 CMP-52 *(proposal)*
  metadataOnly: 'You can see that this check-in exists, not what it says.', // *(proposal)*
  earlier: (seq: number, of: number) => `You're reading version ${seq} of ${of}.`, // *(proposal)*
  readCurrent: 'Read the current version', // *(proposal)*
} as const;

/** 12 CMP-40's read view: status words *(inferred in 12)*, written lower-case in brackets as 09 W-04 does. */
export const ITEM_STATES = { open: 'open', done: 'done', dropped: 'dropped' } as const;

/** 09 §3.5's chip for a shared check-in, and its screen-reader text. */
export const SUBMITTED_CHIP = { word: 'Submitted', means: 'Submitted and locked' } as const;

/** 09 SCR-05's acknowledgement (12 CMP-49). */
export const ACKNOWLEDGE = {
  heading: 'Acknowledge',
  help: "Acknowledging means you've read this, not that you agree. You can add a note. It's kept with the check-in and shown to the same people.",
  addNote: 'Add a note (optional)',
  noteLabel: 'Your note', // *(proposal)*
  button: 'Acknowledge',
  pending: 'Acknowledging…',
  /** UX-07: the relative part only beside the date. */
  due: (date: string, days: number) => `Due ${date} · ${days === 0 ? 'today' : `in ${days} ${days === 1 ? 'day' : 'days'}`}`,
  overdue: (date: string) => `Acknowledgement due ${date} · overdue`,
  done: (date: string, withNote: boolean) => `Acknowledged ${date}${withNote ? ' · Your note was added.' : ''}`,
  /** 12 CMP-49 `others`. */
  doneOther: (date: string) => `Acknowledged on ${date}`,
  awaitingOther: (subject: string) => `Not acknowledged yet by ${subject}`, // *(proposal)*
  noteHeading: (subject: string) => `${subject}'s note`, // *(proposal)*
  yourNote: 'Your note',
} as const;

export const VERSIONS = {
  heading: 'Versions',
  /** 12 CMP-50: number · event · date and time · actor · reason. */
  entry: (seq: number, amended: boolean, at: string, by: string) => `Version ${seq} · ${amended ? 'Amended' : 'Submitted'} ${at} · ${by}`,
  current: '(current)',
  read: (seq: number) => `Read version ${seq}`,
  reason: (words: string) => `Reason: ${words}`,
} as const;

/** API-018's reasons as the author picks them; `returned` is the resubmission after HR's return, never offered. */
export const AMEND = {
  /** The drawer's name; who the check-in is with is the first line of its body. */
  drawerTitle: 'Amend a check-in', // *(proposal)*
  done: 'Amendment submitted', // *(proposal)*
  missing: "This check-in can't be amended. Only its author can, once it is shared.", // *(proposal)*
  title: (subject: string) => `Amend the check-in with ${subject}`, // *(proposal)*
  documentTitle: 'Amend check-in', // *(proposal)*
  back: 'Check-in',
  reasonPart: 'Reason',
  stepsLabel: 'Parts of this amendment',
  reasonLabel: 'Why are you changing it?', // *(proposal)*
  reasons: { correction: 'To correct a mistake', added_detail: 'To add detail', other: 'Another reason' }, // *(proposal)*
  noteLabel: 'Reason (optional)', // *(proposal)*
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the signature stays: callers pass the name
  submit: (_subject: string) => 'Submit amendment', // *(proposal)*
  submitting: 'Submitting…',
  cancel: 'Cancel',
} as const satisfies { reasons: Record<AmendReason, string> } & Record<string, unknown>;

/** Reasons as the version list writes them, `returned` included. */
export const AMEND_REASON_WORDS = { ...AMEND.reasons, returned: 'Returned for edit' } as const;

/** 09 §3.6's line, as sentences: who sees it (the named people from the API), then the clauses a check-in always has. */
export const VISIBLE_TO = {
  /** "Seen by you, Manager B (manager) and Delegate D (delegate)." The people come from the API; `list` joins them. */
  seenBy: (list: string): string => `Seen by ${list}.`,
  and: 'and',
  you: 'you',
  relation: {
    subject: (name: string) => name,
    author: (name: string) => `${name} (author)`,
    manager: (name: string) => `${name} (manager)`,
    delegate: (name: string, until: string | null) => (until ? `${name} (delegate until ${until})` : `${name} (delegate)`),
    reviewer: (name: string, until: string | null) => (until ? `${name} (reviewer until ${until})` : `${name} (reviewer)`),
    department_head: (name: string, _until: string | null, department: string | null) =>
      department ? `${name} (${department} department head)` : `${name} (department head)`,
    skip_level: (name: string) => `${name} (skip-level)`,
  } satisfies Record<Relation, (name: string, until: string | null, department: string | null) => string>,
  checkin: (told: string) => [
    'Future managers see only the shared notes and released outcomes.',
    `HR sees it only through an open case, and ${told} would be told.`,
    "System admins can't see it.",
  ],
} as const;
