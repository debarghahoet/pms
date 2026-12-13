// What needs a manager's look on a person: the counts, the kinds of thing, and the one rule that reads them, shared by My team (its table, list, drawer and a
// person's page, ws-team.ts) and Home's "Look at these first" (ws-home.ts), so every screen asks the same question of the same counts.
import { z } from 'zod';
import { Count } from './http.ts';

/** What needs a manager's look on one person: each is a count of things, never their words. */
export const WsTeamAttentionCounts = z.strictObject({
  /** Check-ins past their due date and not yet held. */
  checkinsOverdue: Count,
  /** Goals with a key result the person owns that has had no update for `WS_HOME_STALE_DAYS` days. */
  goalsNotUpdated: Count,
  /** Manager reviews the signed-in person still owes for them, in a cycle that is at that step. */
  reviewsWaiting: Count,
  /** Action items they own that are past their date. */
  actionsOverdue: Count,
  /** Goals of the quarter, not closed, that are at risk or off track. */
  goalsAtRisk: Count,
  /** Targets of the quarter that are behind the pace of the quarter. */
  targetsBehind: Count,
});
export type WsTeamAttentionCounts = z.infer<typeof WsTeamAttentionCounts>;

export const WS_TEAM_ATTENTION_KINDS = ['checkins_overdue', 'goals_not_updated', 'reviews_waiting', 'actions_overdue', 'goals_at_risk', 'targets_behind'] as const;
export const WsTeamAttentionKind = z.enum(WS_TEAM_ATTENTION_KINDS);
export type WsTeamAttentionKind = z.infer<typeof WsTeamAttentionKind>;

/** The count each kind of attention is read from. */
const ATTENTION_COUNT: Readonly<Record<WsTeamAttentionKind, keyof WsTeamAttentionCounts>> = {
  checkins_overdue: 'checkinsOverdue',
  goals_not_updated: 'goalsNotUpdated',
  reviews_waiting: 'reviewsWaiting',
  actions_overdue: 'actionsOverdue',
  goals_at_risk: 'goalsAtRisk',
  targets_behind: 'targetsBehind',
};

/**
 * The one rule for what needs a manager's look on a person, used by My team's table, list and drawer, a person's page and Home's "Look at these first":
 * each kind of thing with a count above zero, in the order of `WS_TEAM_ATTENTION_KINDS`. Nothing else is attention, and nothing here is worked out twice.
 */
export function attentionKinds(counts: WsTeamAttentionCounts): { kind: WsTeamAttentionKind; count: number }[] {
  return WS_TEAM_ATTENTION_KINDS.flatMap((kind) => (counts[ATTENTION_COUNT[kind]] > 0 ? [{ kind, count: counts[ATTENTION_COUNT[kind]] }] : []));
}

/** How many things need a look on a person. */
export const attentionTotal = (counts: WsTeamAttentionCounts): number => attentionKinds(counts).reduce((sum, item) => sum + item.count, 0);

/** Whether anything needs a look on them. */
export const needsAttention = (counts: WsTeamAttentionCounts): boolean => attentionTotal(counts) > 0;

/** The order people are listed in: those with the most to look at first (then the caller's own order, by name). */
export const moreAttention = (a: WsTeamAttentionCounts, b: WsTeamAttentionCounts): number => attentionTotal(b) - attentionTotal(a);
