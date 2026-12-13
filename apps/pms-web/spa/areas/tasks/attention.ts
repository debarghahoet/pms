// The workspace's own things that need the person (API-330's attention list: feedback to give, a review to write, a goal to approve, a 1:1 to
// follow up, and so on), as My tasks lists them beside the check-ins. They are the same items Home's "Needs your attention" shows, in the same
// words and at the same addresses, so the two never disagree (the tests hold the words and addresses to Home's). Pure: no I/O.
import type { WsHomeAttention } from '@pms/contracts/api';
import { daysBetween, formatDate } from '../../format.ts';
import { TASK_GLYPH } from '../../shared/taskRow/glyphs.ts';
import { TASKS } from './copy.ts';
import type { TaskRowData, Urgency } from './row.ts';
import type { GroupKey } from './route.ts';

/** Where an item opens: the record, or the list when a group of them is one item. */
export function attentionHref(item: WsHomeAttention): string {
  const id = item.id;
  switch (item.kind) {
    case 'feedback_to_give':
      return id === null ? '/feedback?tab=give' : `/feedback?tab=give&respond=${id}`;
    case 'self_review':
    case 'review_acknowledge':
      return id === null ? '/reviews' : `/reviews/${id}`;
    case 'assessments_waiting':
      return '/reviews?tab=team';
    case 'key_result_stale':
      return id === null ? '/goals?view=mine' : `/goals?objective=${id}`;
    case 'target_behind':
      return id === null ? '/targets?pace=behind' : `/targets?target=${id}`;
    case 'action_items_due':
      return id === null ? '/one-on-ones?tab=actions' : `/one-on-ones/meetings/${id}`;
    case 'meeting_soon':
      return id === null ? '/one-on-ones' : `/one-on-ones/meetings/${id}`;
    case 'approvals_waiting':
      return '/goals?view=team';
    case 'goal_returned':
      return id === null ? '/goals?view=drafts' : `/goals?objective=${id}`;
  }
}

/** An item with no date of its own (a target behind pace, a key result to update, a review to read) is for now: it is listed with this week's. */
const undated = (item: WsHomeAttention): boolean => item.dueOn === null || item.kind === 'target_behind';

/** The urgency group of an item, as a check-in's is: overdue after its date, this week within the next seven days, later after that. */
export function attentionGroup(item: WsHomeAttention, today: string): GroupKey {
  if (undated(item) || item.dueOn === null) return 'thisWeek';
  const days = daysBetween(today, item.dueOn);
  return days < 0 ? 'overdue' : days <= 7 ? 'thisWeek' : 'later';
}

/** The day a row is sorted by within its group: null when it has none, which sorts last. */
export const attentionDue = (item: WsHomeAttention): string | null => (undated(item) ? null : item.dueOn);

function whenOf(item: WsHomeAttention, today: string): string | null {
  if (undated(item) || item.dueOn === null) return null;
  const days = daysBetween(today, item.dueOn);
  const date = formatDate(item.dueOn, { dense: true, today });
  if (item.kind === 'meeting_soon') return days === 0 ? TASKS.row.today : days === 1 ? TASKS.row.tomorrow : date;
  if (days === 0) return TASKS.row.dueToday;
  return days < 0 ? TASKS.row.wasDueOn(date) : TASKS.row.dueOn(date);
}

/** One item as a row of the list. A meeting is never late, so its glyph keeps the muted ink. */
export function attentionRow(item: WsHomeAttention, today: string): TaskRowData {
  const when = whenOf(item, today);
  const days = undated(item) || item.dueOn === null || item.kind === 'meeting_soon' ? null : daysBetween(today, item.dueOn);
  const urgency: Urgency | undefined = days === null ? undefined : days < 0 ? 'overdue' : days <= 2 ? 'soon' : undefined;
  const kind = TASKS.attention.kind[item.kind];
  const meta = when === null ? kind : `${kind} · ${when}`;
  return {
    key: `${item.kind}:${item.id ?? 'group'}`,
    href: attentionHref(item),
    title: TASKS.attention.heading(item),
    meta,
    urgency,
    glyph: TASK_GLYPH[item.kind],
    glyphLabel: TASKS.row.glyph.todo,
    description: `${TASKS.row.glyph.todo} · ${meta}`,
    starts: false,
  };
}
