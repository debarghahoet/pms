// The pilot demo layer's words (db/seed/pilot.ts): KPI titles and descriptions, a person's monthly notes, a manager's comments, and self
// feedback. Synthetic and short: role labels only, no real names, companies or products. The manager's levels are 1 to 4 (Not started, Off track, On track,
// Beyond expectations; decision P2): a rating's text is picked to fit its level. The person gives no level, so their notes name none.

export interface KpiText {
  readonly title: string;
  readonly description: string;
}

/** What the person writes about a KPI in a month: a comment only (the person gives no level since 21 Dec), so none of it names one. */
export const NOTES: readonly string[] = [
  'Slower than planned. Two other requests came in and this slipped. I have blocked time for it next week.',
  'Only part of this moved. I underestimated the work and I am splitting it into smaller steps.',
  'Steady progress. The main part is done and the rest is waiting on a review from another team.',
  'On the way. I finished the first half and learned what the second half needs.',
  'Delivered what we agreed. A few small follow-ups are left, and none of them blocks anyone.',
  'Went well this month. The work is in use and I have collected feedback from the people who rely on it.',
  'Finished early and the result is better than we planned. I wrote it up so others can reuse it.',
  'Ahead of plan. Other teams have started using it and I am helping them get set up.',
];

/** What the manager writes with a rating, by the level given (1 Not started, 2 Off track, 3 On track, 4 Beyond expectations). It never opens with a label. */
export const RATING_BY_LEVEL: Readonly<Record<1 | 2 | 3 | 4, readonly string[]>> = {
  1: ['I have not seen this get going yet. Let us look at what is in the way and agree a first small step for next period.', 'Nothing to review yet. I would like to understand what got in the way.'],
  2: ['Some progress, but behind the plan. A bit more focus on the last part would bring it back.', 'The main goal is within reach, and I would like to see the follow-ups closed sooner.'],
  3: ['Strong work. It was delivered as agreed and people noticed.', 'Reliable and well communicated. This is what we asked for.'],
  4: ['Excellent. More than we asked for, and others benefited from it.', 'A great result. Thank you for writing it up so the team can reuse it.'],
};

/**
 * Self feedback (decision P10). Tech and Marketing use the company set: three answers in the company questions' order (what went well,
 * what was hard, what to get better at). Product has a set of its own, four questions, so its answers are four.
 */
export const PRODUCT_QUESTIONS: readonly string[] = [
  'What did you ship or move forward?',
  'Where did you get stuck?',
  'What did you learn from users?',
  'What will you focus on next month?',
];
export const SELF_FEEDBACK_TEXT = {
  tech: [
    'The retry service is in production and the on-call runbook has already been used once.',
    'Alert ownership was unclear for a while, which cost me two days.',
    'Writing short design notes before I start, so reviews are quicker.',
  ],
  product: [
    'The onboarding checklist launched and the first customer interviews are done.',
    'Balancing interview scheduling with the roadmap work. Calendars were tight.',
    'Users want the checklist to remember where they stopped, and most skip the intro video.',
    'Turning the interview notes into a one-page summary the whole team will read.',
  ],
  other: [
    'The release went out on time and the follow-up fixes were small.',
    'Waiting on reviews. Some changes sat for several days.',
    'Estimating work more carefully, and saying early when a date is at risk.',
  ],
  reply: 'Thank you for writing this. The design notes idea is a good one: let us try it on the next piece of work and see how reviews go.',
  requestNote: 'It would help to hear how the quarter is going before our next one to one. A few lines is fine.',
} as const;

export const TECH_ASSIGNED: readonly KpiText[] = [
  { title: 'Ship the payments retry service with on-call runbook', description: 'Retries for failed payment calls, with a runbook the on-call engineer can follow without asking anyone.' },
  { title: 'Keep code review turnaround under a day', description: 'Review the pull requests assigned to you within one working day, and say early when you cannot.' },
  { title: 'Mentor the two new joiners', description: 'A weekly check-in with each new joiner, and pair on their first change to the main codebase.' },
];
export const TECH_OWN: readonly KpiText[] = [
  { title: 'Learn the observability tooling', description: 'Build one dashboard and one alert for the service I work on.' },
  { title: 'Give one internal talk', description: 'Share what I learned about retries and idempotency with the wider team.' },
];
export const PRODUCT_ASSIGNED: readonly KpiText[] = [
  { title: 'Launch the onboarding checklist', description: 'Define the steps, ship the first version and measure how many new customers finish it.' },
  { title: 'Run five customer interviews each quarter', description: 'Talk to five customers, write up the themes and share them with the team.' },
  { title: 'Keep the roadmap document current', description: 'Update the roadmap after every planning meeting, so nobody works from an old copy.' },
];
export const PRODUCT_OWN: readonly KpiText[] = [
  { title: 'Learn SQL for self-serve analysis', description: 'Answer my own questions about usage without waiting for an analyst.' },
  { title: 'Spend a week with the support team', description: 'Sit in on support conversations and bring back the three most common problems.' },
];

/** Assigned KPIs for the other reports, a pool each team draws from. */
export const OTHER_TECH: readonly KpiText[] = [
  { title: 'Reduce flaky tests in the checkout suite', description: 'Find and fix the tests that fail without a code change, starting with the worst ten.' },
  { title: 'Document the deployment steps', description: 'One page that a new engineer can follow to deploy the service on their own.' },
  { title: 'Cut the build time of the main repository', description: 'Find the slowest steps in the build and agree a target with the team.' },
];
export const OTHER_PRODUCT: readonly KpiText[] = [
  { title: 'Write the specification for the reporting feature', description: 'A clear specification with the problem, the users and what is out of scope.' },
  { title: 'Review the metrics dashboard each month', description: 'Look for changes in the main figures and tell the team what you found.' },
  { title: 'Prepare the quarterly product review', description: 'Collect the results and the lessons from the quarter in one short document.' },
];
