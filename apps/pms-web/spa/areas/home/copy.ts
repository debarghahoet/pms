// Home's words. The exemplar page (docs/dev/workspace-ui.md): the home module replaces it with the dashboard.

export const HOME_PAGE = {
  title: 'Home',
  /** API-340 couldn't be read and there is nothing from an earlier read. */
  failed: "Your place in the organisation couldn't be loaded.",
  you: { title: 'You', relation: 'Signed in as', admin: 'Admin', manager: 'Manager' },
  team: {
    title: 'Your team',
    note: 'Your manager and the people who report to you.',
    managerOf: 'Your manager',
    report: 'Reports to you',
    /** The section's action for an admin, to the people admin. */
    manage: 'Manage people',
  },
  /** Nobody above and nobody below: the organisation's first days, or a person not yet placed in it. */
  empty: {
    title: 'No team yet',
    admin: 'Add the people you work with and set who reports to whom. They appear here once they are in.',
    other: 'Your manager and your reports appear here once an admin has set them.',
    action: 'Add people',
  },
  /** A person's line under their name; the parts that are known, in this order. */
  role: (designation: string | null, department: string | null) => [designation, department].filter(Boolean).join(' · '),
  noRole: 'No designation yet',
} as const;
