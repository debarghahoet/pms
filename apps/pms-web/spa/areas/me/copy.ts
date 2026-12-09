// The Me area's words. Me has no navigation item of its own now (its page is a pointer to Home); the address still works
// for links and bookmarks that were made before the workspace.

export const ME = {
  title: 'My performance',
  empty: {
    title: 'Your performance is on Home',
    body: 'Your goals, one-on-ones, feedback and reviews are summarised on Home, with each one a click away.',
    action: 'Go to Home',
  },
} as const;
