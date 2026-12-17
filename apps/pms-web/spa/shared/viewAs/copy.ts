// Every word admin view-as shows (shared/viewAs). Plain words, sentence case.

/** The id of the visible words that say why a control is off: the bar's "view only" (ViewAsBanner). */
export const VIEW_ONLY_REASON_ID = 'view-only-reason';

export const VIEW_AS = {
  /** The people page, where an admin lands after leaving a viewing. */
  exitPath: '/people',
  /** Home, where the app reloads as the viewed person. */
  startPath: '/home',
  banner: {
    /** "Viewing as Tech Engineer A · view only": each thing said once ("view only" already means nothing can be changed). Also the reason a disabled control gives (VIEW_ONLY_REASON_ID); the screens' tests read "view only" in it. */
    viewing: (name: string) => `Viewing as ${name} · view only`,
    /** The same words around the name, for the bar drawn before the name is known. */
    viewingBefore: 'Viewing as ',
    viewingAfter: ' · view only',
    /** Between the words and the time left. */
    separator: ' · ',
    timeLeft: (minutes: number) => `${minutes} min left`,
    exit: 'Stop viewing',
    /** The button's accessible name: it starts with the visible words, and says whose viewing ends, for a list of buttons read out of context. */
    exitAs: (name: string) => `Stop viewing as ${name}`,
    exiting: 'Stopping…',
    /** The API refused to end the viewing, and the notice bar has nothing to say about it. */
    exitFailed: "The viewing didn't end. Try again.",
  },
  button: {
    open: (name: string) => `View as ${name}`,
    short: 'View as',
  },
  dialog: {
    title: (name: string) => `View as ${name}`,
    description: (minutes: number) =>
      `You'll see the app as they do, for ${minutes} minutes. It's view only: you can't change anything, and their private 1:1 notes, 360 answers and check-in to-dos stay hidden. Your reason is recorded.`,
    reason: 'Reason',
    reasonHelp: 'Say why you need to see this, in 5 to 300 characters.',
    reasonTooShort: 'Write at least 5 characters.',
    reasonTooLong: 'Keep it to 300 characters or fewer.',
    cancel: 'Cancel',
    start: 'Start viewing',
    starting: 'Starting…',
    /** The API refused: the person can no longer be viewed, or the admin's role has changed. */
    refused: "Viewing didn't start. Check that the person is still active and that you're still an admin, then try again.",
  },
  /** The visible reason a write control is disabled while viewing: its id is VIEW_ONLY_REASON_ID. */
  viewOnly: 'View only',
} as const;
