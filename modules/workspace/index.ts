// Public interface of the workspace module (docs/dev/workspace.md): goals, targets, one-on-ones, 360 feedback,
// reviews, people, the home dashboard and insights. Other code imports only this file. pms-web's adapter
// (apps/pms-web/src/routes/workspace.ts) serves every entry of WORKSPACE_ENDPOINTS.
import { orgEndpoints } from './core/orgEndpoints.ts';
import type { WsRoute } from './core/index.ts';
import { feedbackEndpoints } from './feedback/endpoints.ts';
import { homeEndpoints } from './home/endpoints.ts';
import { insightsEndpoints } from './insights/endpoints.ts';
import { meetingsEndpoints } from './meetings/endpoints.ts';
import { okrEndpoints } from './okr/endpoints.ts';
import { peopleEndpoints } from './people/endpoints.ts';
import { prefsEndpoints } from './prefs/endpoints.ts';
import { reviewsEndpoints } from './reviews/endpoints.ts';
import { targetsEndpoints } from './targets/endpoints.ts';
import { teamEndpoints } from './team/endpoints.ts';
import { viewAsEndpoints } from './viewas/endpoints.ts';

// What the pilot's modules (modules/pilot) build on: the core's helpers, through this index as every module's neighbours use it.
export * from './core/index.ts';
export type { WsActor, WsContext, WsRoute } from './core/index.ts';
// The pilot's Keka sync deactivates a person who left, and admits an address, by the people admin's own rules.
export { deactivate, deactivateWithPlan } from './people/person.ts';
// The Keka import writes an invitation row with no mailer, as adding a person does, and creates departments by the same path.
export { invitationStmt } from './people/invitation.ts';
// The pilot's identity tests watch what the people admin mails.
export { peopleEndpointsWith } from './people/endpoints.ts';
export type { MailSender } from './people/mail.ts';
export { addDepartment } from './people/departments.ts';
export { allowedDomains, hasCompanyAddress } from './people/rules.ts';
// The pilot's email outbox (P12) sends with the invitations' own SMTP client, and names its messages by the same types.
export { type SmtpConfig, SMTP_WORST_CASE_MS, smtpConfigFrom, smtpMailSender } from './people/smtp.ts';
export type { MailMessage, MailResult } from './people/mailTypes.ts';
export {
  isPilot,
  leaveDepartmentStmts,
  noPinnedManagerGuard,
  type OrgOverrideField,
  pinnedManagerSql,
  POD_LINE_REASON,
  podLineOverrideStmts,
  upsertOrgOverrideStmt,
  withdrawStaleSelfFeedbackStmts,
} from './people/overrides.ts';
export { buildSlashPlan, idsParam, noLoopGuard, reattachClosureStmts, reportsToMove, type SlashPlan, stillActiveGuard } from './people/slash.ts';

/** Every workspace endpoint, each module's table in turn. */
export const WORKSPACE_ENDPOINTS: readonly WsRoute[] = [
  ...orgEndpoints,
  ...prefsEndpoints,
  ...viewAsEndpoints,
  ...okrEndpoints,
  ...targetsEndpoints,
  ...meetingsEndpoints,
  ...feedbackEndpoints,
  ...reviewsEndpoints,
  ...peopleEndpoints,
  ...homeEndpoints,
  ...insightsEndpoints,
  ...teamEndpoints,
];

/**
 * What the pilot site serves of the workspace (PRODUCT = "pilot"): the organisation (me, the people picker), preferences,
 * view-as and people admin. An allowlist: a module added to WORKSPACE_ENDPOINTS above is not on the pilot until it is named here.
 */
export const PILOT_WORKSPACE_ENDPOINTS: readonly WsRoute[] = [...orgEndpoints, ...prefsEndpoints, ...viewAsEndpoints, ...peopleEndpoints];
