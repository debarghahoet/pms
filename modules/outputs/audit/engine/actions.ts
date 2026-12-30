// The action allow-list (08 §3.12: `action` is checked in code, not by a CHECK on a hot table).
// It is data, not code: each build item that writes a name adds it here, with the section that
// names it (08 §A4.3). Content reads end in `.view`, which "Access to my records" selects on (§6.7).
// D10's team changes are audited with no approval step: HR is notified and corrects (§A1.2).
import { PERSONA_SIGN_IN_AUDIT_ACTION } from '@pms/contracts/api';

export const AUDIT_ACTIONS = [
  // Authentication and security (§8.2, §8.4, §8.5, §8.6). A refused sign-in after a valid ID token or access code
  // is its sign-in action with decision 'deny' and the outcome as reason code (AZ-102).
  'auth.sign_in',
  'auth.step_up',
  'auth.sign_out',
  'security.kill_switch',
  // Staging's persona sign-in (§A4.1a, WI-LL-55): its own name, so it can't be read as a Google sign-in
  PERSONA_SIGN_IN_AUDIT_ACTION,
  // Cycles and windows (§5.1 B-01, §5.2 B-02, §5.8, §9.3)
  'cycle.schedule',
  'cycle.open',
  'cycle.release_date',
  'cycle.release_open',
  'window.close',
  // Check-ins (§5.4 B-03 to B-09; 06 §13.2)
  'checkin.start',
  'checkin.submit',
  'checkin.discard',
  'checkin.acknowledge',
  'checkin.amend',
  'checkin.view',
  // An action item's own status (API-010, WI-LL-15): 08 names only its policy action, action_item.own_status
  'action_item.status',
  // Reviews, outcomes and ratings (§5.5 B-10, B-11; §5.6 B-13; §5.7 B-14; §5.8)
  'review.submit',
  'outcome.release',
  'week.finalise',
  'rating.submit',
  'rating.dept_head_approve',
  'rating.dept_head_not_required',
  'rating.return',
  // Waivers (§5.13 B-15, B-16)
  'waiver.create',
  'waiver.reopen',
  // Lines and teams (§5.9; §A1.2, D10)
  'org.line_change',
  'team.joiner',
  'team.notice',
  'team.notice_withdrawn',
  'team.exit',
  'team.move.request',
  'team.move.accept',
  'team.move.decline',
  'team.move.withdraw',
  'team.move.expire',
  'team.correct',
  // The people load (§A1.2, D10)
  'people_load.create',
  'people_load.hold',
  'people_load.approve',
  'people_load.apply',
  // Company settings (§A1.3, D5, D64)
  'company_settings.draft',
  'company_settings.submit',
  'company_settings.approve',
  'company_settings.reject',
  'company_settings.effective',
  // Goals, evidence and uploads (§A1.4, §A1.6, D26, D65)
  'goal.draft',
  'goal.propose',
  'goal.agree',
  'goal.change',
  'goal.judge',
  'goal.drop',
  'goal.view',
  'kpi_link.set',
  'evidence.add',
  'evidence.remove',
  'upload.store',
  'upload.view',
  'upload.delete',
  // Feedback and talent (§5.11, §5.12)
  'feedback.respond',
  'talent.move',
  // Data movement and print (§10.2, §11.4, API-022)
  'import.commit',
  'export.create',
  'print',
  // Cases (06 §13.2)
  'case.approve',
  // The workspace (docs/dev/workspace.md): people admin, goals, targets, one-on-ones, 360 feedback, reviews and its
  // settings. Writes only, with the changed field names as details; content reads are not audited there yet.
  'people.add',
  'people.update',
  'people.role',
  'people.invite',
  'objective.write',
  'key_result.write',
  'target.write',
  'meeting.write',
  'feedback.write',
  'feedback.release',
  'review.write',
  'review.publish',
  'workspace.setting',
  // The KPI-and-feedback pilot (pilot branch only; modules/pilot): KPIs, their monthly entries and self feedback. Writes only,
  // with the changed field names as details, as the workspace's.
  'pilot.kpi.write',
  'pilot.kpi_month.write',
  'pilot.self_feedback.write',
  // Written content opened by someone other than the person and their direct manager (owner, 30 Dec): the resource type is
  // the kind of content, the one id its subject, and a reader's repeats in an IST day write nothing.
  'pilot.content.view',
  // Pilot org tree, pods, configurable positions, manual overrides, slash-and-reparent, and Keka webhook ingestion (D10 pilot exception).
  'pilot.org.pod.write',
  'pilot.org.position.write',
  'pilot.org.member.assign',
  'pilot.org.override.reset',
  'pilot.org.slash',
  'pilot.keka.ingest',
  // An admin viewing the workspace as another person, read-only (API-347, API-348; sign-out ends it too). The admin is
  // the actor and the viewed person the subject; the reason is kept in ws_view_as, not in the event (AZ-103).
  'admin.view_as_start',
  'admin.view_as_stop',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

const KNOWN: ReadonlySet<string> = new Set(AUDIT_ACTIONS);

export function isAuditAction(s: unknown): s is AuditAction {
  return typeof s === 'string' && KNOWN.has(s);
}

/** A content read (D71, §6.7): its action ends in `.view`. */
export function isReadAction(action: AuditAction): boolean {
  return action.endsWith('.view');
}
