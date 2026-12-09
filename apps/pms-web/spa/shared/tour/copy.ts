// Every word the guided tours show, in plain language. No product or company names. A step is a title and one or two
// sentences; tours.ts says which element each one points at.

export const TOUR = {
  /** The person menu's entries, one per tour the person may take. */
  menu: {
    everyone: 'Take the tour',
    manager: 'Tour for managers',
    /** An admin's one tour is their "Take the tour": it holds the essentials of the others. */
    admin: 'Take the tour',
    /** The employee tour, for an admin, who has the combined one as "Take the tour". Never offered unasked. */
    everyoneForAdmin: 'Tour of the basics',
  },
  /** The small dialog that offers a tour. It never starts one unasked. */
  offer: {
    start: 'Start the tour',
    later: 'Not now',
    everyone: {
      title: 'Welcome. Want a quick tour?',
      body: 'It takes about a minute and shows where things are. You can stop at any time, and find it again in the menu with your name.',
    },
    manager: {
      title: 'Want a tour of your team tools?',
      body: 'A few steps on your team’s goals, approvals, targets and Insights. You can stop at any time.',
    },
    admin: {
      title: 'Welcome. Want a quick tour?',
      body: 'It takes about a minute: your home page, then adding people, departments, review cycles and viewing as someone. You can stop at any time, and find it again in the menu with your name.',
    },
  },
  everyone: {
    home: {
      title: 'Your home page',
      body: 'This is where you land. The Needs your attention list shows what is waiting for you, so start here each day.',
    },
    goals: {
      title: 'Goals',
      body: 'A goal says what you are working towards, with results you can measure. Add one with the main button, then open it to update your progress as the work moves.',
    },
    targets: {
      title: 'Targets',
      body: 'A target is a number you keep track of over time, such as sales or tickets closed. Add one, then record your figures as they come in.',
    },
    oneOnOnes: {
      title: '1:1s',
      body: 'Plan your 1:1s here. Both of you add talking points before, and notes and action items after.',
    },
    feedback: {
      title: 'Feedback',
      body: 'Ask colleagues for feedback, or write feedback for someone else. What comes back is collected for you in one place.',
    },
    reviews: {
      title: 'Reviews',
      body: 'When a review cycle is open, the reviews you need to write, and your own, are listed here. A review ends with a grade.',
    },
    again: {
      title: 'Find this tour again',
      body: 'Open the menu with your name and choose Take the tour whenever you want to see it again.',
    },
  },
  manager: {
    teamViews: {
      title: 'Your team’s views',
      body: 'Switch between your own work and your team’s with the tabs at the top. Look for the same switch on Targets, 1:1s and Reviews.',
    },
    approvals: {
      title: 'Approving goals',
      body: 'When someone on your team puts a goal forward, it waits for you in this list. Open it to approve it, or send it back with a comment.',
    },
    teamTargets: {
      title: 'Targets for your team',
      body: 'Add a target for someone who reports to you: choose the person, the number and the period. They record their figures against it.',
    },
    teamReviews: {
      title: 'Reviews for your team',
      body: 'The reviews you need to write for your team appear here when a cycle is open. Open one to give your assessment and a grade.',
    },
    insights: {
      title: 'Insights',
      body: 'See how your team is doing at a glance: progress on goals, who is on track, and who may need help.',
    },
  },
  admin: {
    addPerson: {
      title: 'Add people',
      body: 'Add someone with their work email, department and manager, then send them an invitation to sign in.',
    },
    bulk: {
      title: 'Add many at once',
      body: 'Have a long list? Add several people in one go instead of one by one.',
    },
    departments: {
      title: 'Departments',
      body: 'Set up the departments and place people in them. Filters and reports follow the departments you create.',
    },
    cycle: {
      title: 'Start a review cycle',
      body: 'Start a cycle to ask for reviews. You choose the period, who takes part and the due dates.',
    },
    calibration: {
      title: 'Calibration',
      body: 'Once reviews are in, compare the grades across teams and adjust them before anyone sees them.',
    },
    settings: {
      title: 'Grade scale',
      body: 'The grades a review can give are set here. Check them before you start a cycle. The questions feedback asks are under Feedback, in Question settings.',
    },
    viewAs: {
      title: 'View as someone',
      body: 'To check what a person sees, open the menu on their row (the three dots) and choose View as. You see their pages but cannot change anything, a banner stays on screen, and the start and stop are recorded.',
    },
  },
} as const;
