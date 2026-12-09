// Every word admin view-as shows (shared/viewAs). Plain words, sentence case.

/** The id of the visible words that say why a control is off: the bar's "view only" (ViewAsBanner). */
export const VIEW_ONLY_REASON_ID = 'view-only-reason';

export const VIEW_AS = {
  /** The people page, where an admin lands after leaving a viewing. */
  exitPath: '/people',
  /** Home, where the app reloads as the viewed person. */
  startPath: '/home',
  banner: {
    /** "Viewing as Tech Engineer A, view only." */
    viewing: (name: string) => `Viewing as ${name}, view only.`,
    /** Who is really signed in: the admin, named. */
    signedInAs: (name: string) => `You are signed in as ${name}.`,
    timeLeft: (minutes: number) => `${minutes} min left`,
    exit: 'Exit',
    /** The button's accessible name: it starts with the visible word, and says whose viewing ends, for a list of buttons read out of context. */
    exitAs: (name: string) => `Exit viewing as ${name}`,
    exiting: 'Leaving…',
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
      `You'll see the app as they do, for ${minutes} minutes. It's view only: you can't change anything, and their private one-on-one notes and 360 answers stay hidden. Your reason is recorded.`,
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
