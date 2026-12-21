// The one map from every state in the product to its colour family (ui-standards, "Every state has its own colour family and
// glyph"). Each kind of state is a Record keyed by the contract's own list, so a state added to a contract without a family here
// fails typecheck. A few kinds add keys for states the screens work out (an entry that is due, an action item that is late): they
// are listed here too, so a screen never chooses a colour. The families are the kit's; its `FAMILY_GLYPH` gives each its shape.
import type {
  PILOT_KEKA_EVENT_STATUS,
  WS_FEEDBACK_REQUEST_STATE,
  WS_FEEDBACK_REVIEWER_STATE,
  WS_INVITATION_SEND_STATE,
  WS_KEY_RESULT_STATE,
  WS_MEETING_STATE,
  WS_OBJECTIVE_APPROVAL_STATE,
  WS_OBJECTIVE_STATE,
  WS_PEOPLE_STATE,
  WS_PROGRESS_STATUS,
  WS_REVIEW_CYCLE_STATE,
  WS_REVIEW_NEXT,
  WS_TARGET_PACE,
  WS_TARGET_STATE,
} from '@pms/contracts/api';
import type { StateFamily } from '@pms/ui';

type Of<List extends readonly string[]> = List[number];
type Tones<Key extends string> = Readonly<Record<Key, StateFamily>>;

/** Every kind of state, each state's family. Keep it to this one place. */
export const STATE_TONE = {
  /** A goal's approval stage: a draft, one sent for approval, an approved one, one sent back. */
  goalStage: { not_required: 'idle', draft: 'idle', submitted: 'waiting', approved: 'good', returned: 'attention' } satisfies Tones<Of<typeof WS_OBJECTIVE_APPROVAL_STATE>>,
  goalState: { draft: 'idle', active: 'progress', closed: 'good', cancelled: 'idle' } satisfies Tones<Of<typeof WS_OBJECTIVE_STATE>>,
  /** How a goal or a key result is going, as its owner last said. */
  progress: { on_track: 'good', at_risk: 'attention', off_track: 'problem' } satisfies Tones<Of<typeof WS_PROGRESS_STATUS>>,
  keyResult: { active: 'progress', cancelled: 'idle' } satisfies Tones<Of<typeof WS_KEY_RESULT_STATE>>,
  target: { active: 'progress', archived: 'idle' } satisfies Tones<Of<typeof WS_TARGET_STATE>>,
  /** A target's pace, an entry that is due, and one that is overdue; "not started" is a target whose period has not begun. */
  targetPace: { ahead: 'good', on_pace: 'good', behind: 'attention', entry_due: 'attention', overdue: 'problem', not_started: 'idle' } satisfies Tones<Of<typeof WS_TARGET_PACE> | 'entry_due' | 'overdue' | 'not_started'>,
  /** A 1:1, and its action items: open, done, due and late. `overdue` is a meeting whose day has gone by. */
  meeting: { scheduled: 'progress', completed: 'good', cancelled: 'idle', overdue: 'problem', action_open: 'progress', action_done: 'good', action_due: 'attention', action_overdue: 'problem' } satisfies Tones<Of<typeof WS_MEETING_STATE> | 'overdue' | 'action_open' | 'action_done' | 'action_due' | 'action_overdue'>,
  feedbackRequest: { open: 'progress', closed: 'idle', released: 'good' } satisfies Tones<Of<typeof WS_FEEDBACK_REQUEST_STATE>>,
  /** A reviewer's own state; `overdue` is a pending one past its due date. */
  feedbackReviewer: { pending: 'waiting', submitted: 'good', declined: 'idle', overdue: 'problem' } satisfies Tones<Of<typeof WS_FEEDBACK_REVIEWER_STATE> | 'overdue'>,
  reviewCycle: { draft: 'idle', self_review: 'progress', manager_review: 'progress', calibration: 'waiting', published: 'good', closed: 'idle' } satisfies Tones<Of<typeof WS_REVIEW_CYCLE_STATE>>,
  /** A person's own review, from where they stand in the cycle. */
  personReview: { awaiting_self: 'progress', awaiting_manager: 'progress', in_calibration: 'waiting', published: 'good', acknowledged: 'good', action_needed: 'attention', overdue: 'problem' } satisfies Tones<'awaiting_self' | 'awaiting_manager' | 'in_calibration' | 'published' | 'acknowledged' | 'action_needed' | 'overdue'>,
  /** A step of a review (the self review, the manager's assessment) for one person: done, open for them now, waiting its turn, or missed. */
  reviewStep: { submitted: 'good', open: 'attention', waiting: 'progress', missed: 'problem' } satisfies Tones<'submitted' | 'open' | 'waiting' | 'missed'>,
  /** What a review asks of the person who opens it next. */
  reviewNext: { write_self: 'attention', acknowledge: 'attention', wait: 'progress', done: 'good' } satisfies Tones<Of<typeof WS_REVIEW_NEXT>>,
  /**
   * A grade by its place in the scale, best first, which an admin can edit (so the colour follows the place, not a name): the best
   * ones are good, the middle one is in progress (meeting what the role asks is not a problem), the next is a point of attention,
   * and the last is a problem. With five grades: Outstanding and Exceeds are green, Meets is sky, Partially meets is amber, Needs improvement is red.
   */
  grade: { top: 'good', upper: 'good', middle: 'progress', lower: 'attention', bottom: 'problem' } satisfies Tones<'top' | 'upper' | 'middle' | 'lower' | 'bottom'>,
  /** A shared check-in. */
  checkin: { submitted: 'good' } satisfies Tones<'submitted'>,
  /** A step of the getting-started list. */
  checklist: { done: 'good' } satisfies Tones<'done'>,
  /** One line of a bulk people upload: waiting its turn, being added, skipped, added, already there, failed; and the check before it. */
  bulkLine: { waiting: 'idle', working: 'progress', skipped: 'attention', added: 'good', exists: 'idle', failed: 'problem', ready: 'good', problem: 'problem', flagged: 'attention' } satisfies Tones<'waiting' | 'working' | 'skipped' | 'added' | 'exists' | 'failed' | 'ready' | 'problem' | 'flagged'>,
  person: { invited: 'waiting', active: 'good', deactivated: 'idle' } satisfies Tones<Of<typeof WS_PEOPLE_STATE>>,
  invitation: { not_configured: 'idle', sent: 'good', failed: 'problem' } satisfies Tones<Of<typeof WS_INVITATION_SEND_STATE>>,
  /** The pilot's org tree: a line set by hand (Keka will not overwrite it), and a pod whose people do not all report to its head. */
  orgTree: { by_hand: 'attention', head_mismatch: 'attention', no_manager: 'attention' } satisfies Tones<'by_hand' | 'head_mismatch' | 'no_manager'>,
  /** What happened to a Keka update (the pilot's org tree log): one the admin must look at is amber, one kept as they set it needs nothing. */
  kekaEvent: { applied: 'good', skipped_override: 'idle', needs_review: 'attention', failed: 'problem' } satisfies Tones<Of<typeof PILOT_KEKA_EVENT_STATUS>>,
  /** The pilot's four KPI ratings, by their level 1 to 4 (PILOT_LEVELS): Beyond expectations is the strong good chip (`RATING_LOOK`). */
  pilotRating: { not_started: 'idle', off_track: 'problem', on_track: 'good', beyond: 'good' } satisfies Tones<'not_started' | 'off_track' | 'on_track' | 'beyond'>,
} as const;

export type StateKind = keyof typeof STATE_TONE;
/** The states of one kind. */
export type StateOf<Kind extends StateKind> = keyof (typeof STATE_TONE)[Kind] & string;

/** A state's family. */
export function stateTone<Kind extends StateKind>(kind: Kind, state: StateOf<Kind>): StateFamily {
  return (STATE_TONE[kind] as Readonly<Record<string, StateFamily>>)[state] as StateFamily;
}
