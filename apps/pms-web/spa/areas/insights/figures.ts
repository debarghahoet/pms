// The people behind a figure: how many of its records a person has, and who has any. No I/O.
import type { WsInsightsPerson } from '@pms/contracts/api';
import type { InsightsFigure } from './copy.ts';

/** How many of a figure's records a person has: 0 means they are not behind it. A review stage counts as 1. */
export function figureCount(item: WsInsightsPerson, figure: InsightsFigure): number {
  switch (figure) {
    case 'goals_on_track':
      return item.goalsOnTrack;
    case 'goals_at_risk':
      return item.goalsAtRisk;
    case 'goals_off_track':
      return item.goalsOffTrack;
    case 'goals_stale':
      return item.goalsStale;
    case 'goals_unaligned':
      return item.goals - item.goalsAligned;
    case 'goals_awaiting_approval':
      return item.goalsAwaitingApproval;
    case 'targets_behind':
      return item.targetsBehind;
    case 'meetings_held':
      return item.oneOnOnesHeld;
    case 'meetings_none':
      return item.oneOnOnesHeld === 0 ? 1 : 0;
    case 'feedback_pending':
      return item.feedbackPending;
    case 'review_awaiting_self':
      return item.reviewStage === 'awaiting_self' ? 1 : 0;
    case 'review_awaiting_manager':
      return item.reviewStage === 'awaiting_manager' ? 1 : 0;
    case 'review_in_calibration':
      return item.reviewStage === 'in_calibration' ? 1 : 0;
    case 'review_published':
      return item.reviewStage === 'published' ? 1 : 0;
    case 'review_acknowledged':
      return item.reviewStage === 'acknowledged' ? 1 : 0;
  }
}

/** The people behind a figure, most records first, then by name. */
export function peopleBehind(items: readonly WsInsightsPerson[], figure: InsightsFigure): { item: WsInsightsPerson; count: number }[] {
  return items
    .map((item) => ({ item, count: figureCount(item, figure) }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.item.person.displayName.localeCompare(b.item.person.displayName, 'en-IN') || a.item.person.id.localeCompare(b.item.person.id));
}

/** Everyone's pending feedback answers added up. */
export const pendingFeedback = (items: readonly WsInsightsPerson[]): number => items.reduce((total, item) => total + item.feedbackPending, 0);
