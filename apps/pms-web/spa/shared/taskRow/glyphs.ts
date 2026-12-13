// The one glyph rule of a task row (ui-standards: list item icon): the glyph is the module the item belongs to, never where it stands. Home's "Needs
// your attention", My tasks' "Open tasks" and My team's attention list draw the same item with the same glyph. A check-in's state is in its words.
import type { IconName } from '@pms/ui';

export const TASK_GLYPH = {
  // the workspace's own items (Home's attention list, and My tasks beside the check-ins)
  feedback_to_give: 'message',
  self_review: 'clipboard',
  review_acknowledge: 'clipboard',
  assessments_waiting: 'clipboard',
  key_result_stale: 'goal',
  goal_returned: 'goal',
  approvals_waiting: 'goal',
  target_behind: 'target',
  action_items_due: 'calendar',
  meeting_soon: 'calendar',
  checkin: 'tasks',
  // what needs a manager's look on a person (My team's attention list)
  checkins_overdue: 'tasks',
  goals_not_updated: 'goal',
  reviews_waiting: 'clipboard',
  actions_overdue: 'calendar',
  goals_at_risk: 'goal',
  targets_behind: 'target',
} as const satisfies Record<string, IconName>;

export type TaskGlyphKind = keyof typeof TASK_GLYPH;
