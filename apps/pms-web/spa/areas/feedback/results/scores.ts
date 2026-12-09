// The results' two summary figures, from the ratings the API returned. Averages arrive as thousandths.
import type { WsFeedbackResults } from '@pms/contracts/api';

/** The average over every rating question, weighted by how many ratings each has; null when nothing was rated. */
export function overallOf(results: WsFeedbackResults): { average: number; count: number } | null {
  let sum = 0;
  let count = 0;
  for (const rating of results.ratings) {
    if (rating.overall.average === null) continue;
    sum += rating.overall.average * rating.overall.count;
    count += rating.overall.count;
  }
  return count === 0 ? null : { average: sum / count / 1000, count };
}

/** The subject's own average over the questions they rated themselves on, to set the others' average against. */
export function selfOf(results: WsFeedbackResults): number | null {
  const values = results.ratings.flatMap((rating) => rating.groups.filter((group) => group.relationship === 'self' && group.average !== null && !group.withheld).map((group) => group.average ?? 0));
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length / 1000;
}
