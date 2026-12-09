// The workspace tables' enumerations (migration 0004, db/schema/workspace.ts), declared once: the schema's CHECKs and
// each module's zod enums are generated from these lists, so the two cannot drift. Imports nothing.

// goals
export const WS_OBJECTIVE_LEVEL = ['company', 'department', 'individual'] as const;
export const WS_OBJECTIVE_STATE = ['draft', 'active', 'closed', 'cancelled'] as const;
/** How an objective or a key result is going, as its owner last said. */
export const WS_PROGRESS_STATUS = ['on_track', 'at_risk', 'off_track'] as const;
export const WS_KEY_RESULT_METRIC = ['number', 'percent', 'currency', 'boolean'] as const;
export const WS_KEY_RESULT_STATE = ['active', 'cancelled'] as const;
/**
 * Whether an objective's owner needs their manager's agreement: `not_required` when nobody has to approve it,
 * otherwise `draft` until it is sent, `submitted` while it waits, then `approved` or `returned` (sent back to change).
 */
export const WS_OBJECTIVE_APPROVAL_STATE = ['not_required', 'draft', 'submitted', 'approved', 'returned'] as const;

// targets
export const WS_TARGET_UNIT = ['number', 'currency', 'percent'] as const;
export const WS_TARGET_DIRECTION = ['higher', 'lower'] as const;
export const WS_TARGET_AGGREGATION = ['sum', 'latest', 'average'] as const;
export const WS_TARGET_CADENCE = ['daily', 'weekly', 'monthly'] as const;
export const WS_TARGET_STATE = ['active', 'archived'] as const;

// one-on-ones
export const WS_MEETING_CADENCE = ['none', 'weekly', 'fortnightly', 'monthly'] as const;
export const WS_MEETING_STATE = ['scheduled', 'completed', 'cancelled'] as const;
export const WS_MEETING_ITEM_KIND = ['talking_point', 'action_item'] as const;
export const WS_MEETING_NOTE_VISIBILITY = ['shared', 'private'] as const;

// 360 feedback
export const WS_FEEDBACK_ANONYMITY = ['anonymous', 'named'] as const;
export const WS_FEEDBACK_REQUEST_STATE = ['open', 'closed', 'released'] as const;
/** `request`: someone asked for feedback about a person. `given`: a person wrote feedback nobody asked for. */
export const WS_FEEDBACK_REQUEST_KIND = ['request', 'given'] as const;
export const WS_FEEDBACK_RELATIONSHIP = ['self', 'manager', 'peer', 'report', 'other'] as const;
export const WS_FEEDBACK_REVIEWER_STATE = ['pending', 'submitted', 'declined'] as const;

// reviews
export const WS_REVIEW_CYCLE_STATE = ['draft', 'self_review', 'manager_review', 'calibration', 'published', 'closed'] as const;
/** A person's potential as a review rates it (`ws_review.proposed_potential`, `final_potential`). */
export const WS_POTENTIAL = ['low', 'medium', 'high'] as const;
/** The performance band a grade of the grade scale falls in: the other axis of a performance and potential grid. */
export const WS_PERFORMANCE_BAND = ['low', 'medium', 'high'] as const;

// comments and change logs
/** What a comment is about (`ws_comment.entity_kind`). */
export const WS_COMMENT_ENTITY_KIND = ['objective'] as const;
/** What a change-log row is about (`ws_activity.entity_kind`): the table it names, without the `ws_` prefix. */
export const WS_ACTIVITY_ENTITY_KIND = [
  'objective',
  'key_result',
  'target',
  'meeting',
  'feedback_request',
  'review_cycle',
  'review',
  'person',
] as const;

// people
export const WS_INVITATION_SEND_STATE = ['not_configured', 'sent', 'failed'] as const;

/** `ws_setting.key`: the rows migration 0004 inserts. */
export const WS_SETTING_KEY = ['grade_scale', 'feedback_questions', 'review_questions'] as const;
/** A question in a question set (`ws_setting`, and the `questions_json` snapshots). */
export const WS_QUESTION_KIND = ['rating', 'text'] as const;
