// The questions of a 360 request and the words of its answers, shared by the feedback the seed writes now (workspace.ts) and its history (feedback-history.ts). Synthetic.
export const FEEDBACK_QUESTIONS = [
  { id: 'delivers', kind: 'rating', text: 'Delivers what they commit to, on time and to a good standard.', required: true },
  { id: 'collaborates', kind: 'rating', text: 'Works well with others and makes the people around them more effective.', required: true },
  { id: 'communicates', kind: 'rating', text: 'Communicates clearly, listens, and keeps people informed.', required: true },
  { id: 'owns', kind: 'rating', text: 'Takes ownership, including when things go wrong.', required: true },
  { id: 'keep_doing', kind: 'text', text: 'What should this person keep doing? Give one or two examples.', required: true },
  { id: 'do_differently', kind: 'text', text: 'What is one thing they could do differently to be more effective?', required: false },
] as const;
export const KEEP = [
  'Explains the reasoning behind a change, so reviews go faster.',
  'Picks up the hard incidents calmly and writes them up well.',
  'Shares what they learn at the end of each sprint.',
  'Helps newer colleagues without being asked.',
];
export const DIFFERENTLY = ['Raise delivery risks a little earlier.', 'Say no more often when the plate is full.', 'Write the design note before starting the work.'];
