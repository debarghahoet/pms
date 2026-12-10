// The order of the people table: the value each column sorts by, and the rows in the order asked for. No I/O.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { roleLine } from './components/people/role.ts';
import type { InsightsSort } from './copy.ts';

const STAGE_ORDER = ['awaiting_self', 'awaiting_manager', 'in_calibration', 'published', 'acknowledged'] as const;

/** The value a column sorts by; null sorts last in either direction. */
function sortValue(item: WsInsightsPerson, sort: InsightsSort): number | string | null {
  switch (sort) {
    case 'name':
      return item.person.displayName.toLowerCase();
    case 'goals':
      return item.goals;
    case 'updated':
      return item.goals - item.goalsStale;
    case 'offTrack':
      return item.goalsOffTrack;
    case 'atRisk':
      return item.goalsAtRisk;
    case 'aligned':
      return item.alignedPercent;
    case 'target':
      return item.targetAchievement;
    case 'lastOneOnOne':
      return item.lastOneOnOneOn;
    case 'given':
      return item.feedbackGiven;
    case 'received':
      return item.feedbackReceived;
    case 'review':
      return item.reviewStage === null ? null : STAGE_ORDER.indexOf(item.reviewStage);
  }
}

/** The rows in the order asked for: ties and the empty values keep the name order, so the order is the same every time. */
export function sortItems(items: readonly WsInsightsPerson[], sort: InsightsSort = 'name', dir: 'asc' | 'desc' = 'asc'): WsInsightsPerson[] {
  const sign = dir === 'asc' ? 1 : -1;
  const byName = (a: WsInsightsPerson, b: WsInsightsPerson): number => a.person.displayName.localeCompare(b.person.displayName, 'en-IN') || a.person.id.localeCompare(b.person.id);
  return [...items].sort((a, b) => {
    const x = sortValue(a, sort);
    const y = sortValue(b, sort);
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    if (x === y) return byName(a, b);
    return (x < y ? -1 : 1) * sign;
  });
}

/** The people whose name or role line holds every word typed (any case); no words keep everyone. */
export function searchItems(items: readonly WsInsightsPerson[], text: string): readonly WsInsightsPerson[] {
  const words = text.toLowerCase().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return items;
  return items.filter((item) => {
    const hay = `${item.person.displayName} ${roleLine(item.person)}`.toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}
