// What the People table's Feedback cell says: both counts, each with its word, so a cell is never a bare pair of numbers ("1 / 3") whose meaning is
// only in a tooltip. It is here, not in ../../copy.ts, while that file is being reworded; fold it into `INSIGHTS.people` when it settles.
export const feedbackWords = (given: string, received: string): string => `${given} given · ${received} received`;
