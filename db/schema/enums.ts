// Every enumeration the schema CHECKs (08 §3 with §A1's changes), declared once (LL-07). The DDL's
// `IN (…)` lists are generated from these through `text(name, { enum })` and `checks()` (_table.ts).
// LL-07 puts this file in packages/contracts/enums.ts, which doesn't exist yet and is AG-03's; this
// file imports nothing, so it can move there unchanged and db/schema import it from @pms/contracts.

// platform (§3.3)
export const DATA_KEY_STATE = ['active', 'decrypt_only', 'destroyed'] as const;
export const PAUSE_WINDOW_KIND = ['quota', 'maintenance', 'incident'] as const;

// org (§3.4, §A1.2: no sync, manager-kept teams)
export const ORG_UNIT_KIND = ['company', 'department', 'pod'] as const;
export const ORG_UNIT_SOURCE = ['load', 'app'] as const;
export const EMPLOYMENT_TYPE = ['employee', 'intern', 'contract', 'unknown'] as const;
export const PERSON_STATUS = ['pre_joining', 'active', 'on_notice', 'exited'] as const;
export const PERSON_CREATED_VIA = ['load', 'manager', 'hr', 'bootstrap'] as const;
export const PERSON_ATTRIBUTE = ['designation_key', 'department_id', 'employment_type', 'status', 'location'] as const;
export const ORG_UNIT_HEAD_SOURCE = ['load', 'hr'] as const;
export const PERSON_ORG_UNIT_KIND = ['department', 'pod'] as const;
export const PERSON_ORG_UNIT_SOURCE = ['load', 'manager', 'hr', 'app'] as const;
export const REPORTING_LINE_KIND = ['primary', 'dotted'] as const;
export const REPORTING_LINE_SOURCE = ['load', 'manager', 'hr_correction', 'hr_backdate', 'succession'] as const;
export const IDENTITY_LINK_STATE = ['unbound', 'active', 'disabled', 'rebind_pending'] as const;
export const DQ_ISSUE_KIND = [
  'manager_unresolved', 'manager_loop', 'worker_type_unknown', 'employment_status_unknown', 'l2_mismatch',
  'department_missing', 'department_head_vacant', 'department_head_ambiguous', 'email_duplicate', 'identity_ambiguous',
  'span_over_15', 'reviewer_invalid', 'pod_missing', 'profile_missing', 'load_held', 'move_unanswered', 'backdated_line',
] as const;
export const DQ_ISSUE_SEVERITY = ['blocking', 'warning'] as const;
export const DQ_ISSUE_STATE = ['open', 'resolved', 'accepted'] as const;
export const TEAM_CHANGE_KIND = ['joiner', 'notice', 'notice_withdrawn', 'exit', 'move', 'hr_correction'] as const;
export const TEAM_CHANGE_REQUESTED_BY_ROLE = ['manager', 'hr_admin'] as const;
export const TEAM_CHANGE_STATE = ['requested', 'scheduled', 'applied', 'declined', 'withdrawn', 'expired'] as const;

// access (§3.5, §A1.2 no data steward, §A1.7 approver slots)
export const APPROVAL_KIND = [
  'role_grant', 'case_grant', 'case_extend', 'break_glass', 'programme_widen', 'population_change', 'rebind',
  'domain_allow_list', 'company_settings', 'people_load',
] as const;
export const APPROVAL_STATE = ['pending', 'approved', 'rejected', 'withdrawn', 'expired'] as const;
export const APPROVER_SLOT = ['hr_sponsor', 'department_head', 'tech_lead', 'hr_admin', 'system_admin', 'leadership'] as const;
export const ROLE = ['hr_admin', 'hrbp', 'programme_owner', 'leadership_viewer', 'system_admin', 'hr_sponsor', 'tech_lead'] as const;
export const ROLE_SCOPE_KIND = ['global', 'departments', 'programme'] as const;
export const ROLE_GRANT_STATE = ['requested', 'active', 'suspended', 'revoked', 'expired', 'rejected'] as const;
export const DELEGATION_CREATED_BY_ROLE = ['manager', 'hr_admin'] as const;
export const DELEGATION_STATE = ['active', 'ended', 'expired', 'auto_ended'] as const;
export const HANDOFF_GRANT_STATE = ['active', 'submitted', 'expired', 'revoked'] as const;
export const SPLIT_RATING_GRANT_STATE = ['active', 'expired', 'revoked'] as const;
export const CASE_REASON_CATEGORY = [
  'performance_improvement_evidence', 'grievance_or_complaint', 'legal_or_regulatory', 'data_principal_request',
] as const;
export const CASE_GRANT_STATE = ['requested', 'rejected', 'withdrawn', 'active', 'closed', 'expired', 'revoked'] as const;
export const CASE_OUTCOME = ['no_action', 'informal_action', 'formal_process', 'escalated', 'legal_hold'] as const;
export const BREAK_GLASS_MODE = ['read', 'repair'] as const;
export const BREAK_GLASS_STATE = ['requested', 'rejected', 'active', 'expired', 'closed'] as const;
export const ACCESS_MODE = ['normal', 'read_only', 'locked'] as const;
export const SESSION_VIA = ['google', 'persona'] as const; // §A1.9: 'persona' only on staging (§A4.1a, WI-LL-55)

// programme (§3.6, §A1.3 Company settings, §A1.9)
export const PROGRAMME_KIND = ['team', 'talent'] as const;
export const PROGRAMME_STATE = ['draft', 'pilot', 'live', 'retired'] as const;
export const PROGRAMME_VERSION_KIND = ['full', 'hotfix'] as const;
export const PROGRAMME_VERSION_STATE = ['draft', 'pending_approval', 'published', 'superseded', 'rejected'] as const;
export const PROGRAMME_SETTING_KEY = ['live_components', 'department_head_review', 'reminder_offsets', 'ack_due_days'] as const;
export const FEATURE_FLAG_KEY = ['d34_counts_per_level', 'weekly_auto_finalise', 'print_history', 'export_work_ethics_column'] as const;
export const COMPANY_SETTINGS_STATE = ['draft', 'pending_approval', 'approved', 'rejected', 'withdrawn'] as const;

// population and cycle (§3.7, §A1.4 the goals family)
export const POPULATION_OVERRIDE_MODE = ['include', 'exclude'] as const;
export const WAIVER_REASON = ['leave', 'on_notice', 'joined_late', 'exited', 'transfer', 'below_tenure', 'other'] as const;
export const WAIVER_SOURCE = ['hr', 'system'] as const;
export const WAIVER_STATE = ['active', 'reopened'] as const;
export const CYCLE_KIND = ['checkin', 'review', 'rating', 'weekly', 'talent', 'goals'] as const;
export const CYCLE_STATE = ['scheduled', 'open', 'closing', 'finalising', 'closed', 'cancelled'] as const;
export const WINDOW_KEY = [
  'main', 'self_review', 'manager_review', 'one_on_one', 'actuals_import', 'work_ethics', 'rating', 'department_head',
  'feedback_nomination', 'feedback', 'assessment', 'acknowledge', 'goal_setting', 'goal_review',
] as const;
export const WINDOW_STATE = ['scheduled', 'open', 'closed'] as const;
export const CYCLE_PARAMETER_KEY = ['winner_roas_cutoff', 'winner_min_spend', 'eligibility_min_spend'] as const;
export const ELIGIBILITY = ['eligible', 'conversation_only', 'ineligible_tenure', 'ineligible_type', 'on_notice', 'excluded'] as const;
export const DEPT_HEAD_STEP = ['off', 'required', 'not_required_is_reviewer', 'not_required_vacant', 'not_required_is_subject'] as const;

// workflow (§3.8, §A1.4)
export const ASSIGNMENT_KIND = [
  'checkin', 'self_review', 'manager_review', 'one_on_one', 'company_rating', 'weekly_review', 'potential_assessment',
  'feedback_nomination', 'goal_setting', 'goal_review',
] as const;
export const ACTOR_ROLE = ['self', 'reviewer'] as const;
export const ASSIGNMENT_STATE = ['pending', 'in_progress', 'submitted', 'missed', 'waived', 'cancelled'] as const;
export const ASSIGNMENT_EVENT = [
  'created', 'started', 'submitted', 'missed', 'waived', 'reopened', 'reassigned', 'returned', 'extended', 'cancelled', 'discarded',
] as const;
export const EVENT_ACTOR_TYPE = ['person', 'system'] as const;

// record (§3.9)
export const RECORD_KIND = ['checkin', 'self_review', 'manager_review', 'one_on_one', 'handoff_note', 'potential_assessment'] as const;
export const RECORD_STATE = ['draft', 'submitted', 'discarded'] as const;
export const ACK_STATE = ['none', 'awaiting', 'acknowledged'] as const;
export const ACTION_ITEM_OWNER = ['self', 'manager'] as const;
export const ACTION_ITEM_STATE = ['open', 'done', 'dropped'] as const;
export const ACK_TARGET_TYPE = ['record', 'outcome'] as const;
export const OUTCOME_KIND = ['company_rating', 'quarter_rating', 'weekly_score'] as const;
export const OUTCOME_MOMENT = ['mid_year', 'annual', 'quarter', 'week'] as const;
export const OUTCOME_STATE = ['draft', 'submitted', 'returned', 'approved', 'released', 'finalised'] as const;
export const DEPT_HEAD_STATE = ['off', 'pending', 'approved', 'returned', 'not_required'] as const;
export const SUGGESTION_BASIS = ['weekly_scores', 'insufficient_weeks', 'none'] as const;
export const WORK_ETHICS_CHECK = ['meets', 'concern'] as const;
export const GUARDRAIL_STATE = ['pass', 'warned', 'justified'] as const;
export const TALENT_BAND = ['low', 'medium', 'high'] as const;
export const TALENT_PLACEMENT_STATE = ['awaiting_assessment', 'placed', 'final'] as const;

// scoring (§3.10, §A1.9 manager entry)
export const RATING_DEFINITION_VERSION_STATE = ['draft', 'published', 'superseded', 'rejected'] as const;
export const TARGET_SOURCE = ['default', 'manager'] as const;
export const METRIC_ACTUAL_SOURCE = ['entry', 'upload'] as const;
export const SCORE_STATE = ['pending', 'computed', 'missing_actuals', 'missing_target'] as const;
export const PROFILE_SOURCE = ['designation_default', 'owner'] as const;

// component and guardrail (§3.11)
export const FEEDBACK_MODE = ['anonymous', 'reviewer_visible'] as const;
export const FEEDBACK_REQUEST_STATE = [
  'nominating', 'awaiting_approval', 'open', 'closed_aggregated', 'closed_sealed', 'visible_until_release', 'sealed', 'deleted',
] as const;
export const NOMINATION_ADDED_BY = ['self', 'reviewer'] as const;
export const NOMINATION_STATE = ['proposed', 'approved', 'declined', 'replaced', 'removed'] as const;
export const GUARDRAIL_RULE = ['BR-50', 'BR-51'] as const;
export const GUARDRAIL_MODE = ['warn', 'block'] as const;
export const GUARDRAIL_RESULT = ['pass', 'warned', 'justified'] as const;
export const GUARDRAIL_ROUTE = ['no_rule', 'concern_evidence', 'justification', 'reason'] as const;

// outputs (§3.12, §A1.2 the people load)
export const IMPORT_KIND = ['kpi_actuals', 'people'] as const;
export const IMPORT_STATE = ['created', 'staging', 'staged', 'held', 'applying', 'committed', 'abandoned', 'expired'] as const;
export const IMPORT_ROW_STATE = ['staged', 'error', 'committed'] as const;
export const IMPORT_CHANGE_KIND = ['new', 'update', 'exit', 'unchanged'] as const;
export const EXPORT_SERIES = ['weekly', 'company_rating'] as const;
export const EXPORT_STATE = ['building', 'published'] as const;
export const NOTIFICATION_KIND = ['event', 'digest', 'oversight', 'security'] as const;
export const NOTIFICATION_STATUS = ['pending', 'sent', 'dead', 'suppressed', 'captured'] as const;
export const JOB_RUN_STATE = ['pending', 'running', 'done', 'failed', 'held', 'cancelled'] as const;
export const AUDIT_ACTOR_TYPE = ['person', 'system', 'break_glass'] as const;
export const AUDIT_DECISION = ['allow', 'deny', 'not_found'] as const;

// goals and evidence (§A1.4, §A1.6)
export const PLAN_STATE = ['draft', 'published', 'retired'] as const; // objective and key_result
export const GOAL_STATE = ['draft', 'proposed', 'agreed', 'judged', 'dropped'] as const;
export const UPLOAD_PARENT_TYPE = ['goal', 'record', 'outcome'] as const;
export const UPLOAD_STATE = ['pending', 'stored', 'attached', 'deleted'] as const;
export const EVIDENCE_KIND = ['link', 'file'] as const;
export const EVIDENCE_STATE = ['active', 'removed'] as const;
