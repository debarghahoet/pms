// The catalogue so far, by 08 §7.3 id. Each group of endpoints adds its record here, except staging's persona sign-in
// (PERSONA_ENDPOINTS, persona.ts), which the route registry adds only on staging with its secret (08 §A4.1a).
import { AUTH_ENDPOINTS } from './auth.ts';
import { CYCLE_ENDPOINTS } from './cycles.ts';
import { HEALTH_ENDPOINTS } from './health.ts';
import { PILOT_ENDPOINTS } from './pilot.ts';
import { PILOT_KEKA_ENDPOINTS } from './pilot-keka.ts';
import { PILOT_NOTIFY_ENDPOINTS } from './pilot-notify.ts';
import { PILOT_ORG_ENDPOINTS } from './pilot-org.ts';
import { RECORD_ENDPOINTS } from './records.ts';
import { SESSION_ENDPOINTS } from './session.ts';
import { SCORECARD_ENDPOINTS } from './scorecards.ts';
import { TASK_ENDPOINTS } from './tasks.ts';
import { TEAM_ENDPOINTS } from './team.ts';
import { WS_FEEDBACK_ENDPOINTS } from './ws-feedback.ts';
import { WS_HOME_ENDPOINTS } from './ws-home.ts';
import { WS_INSIGHTS_ENDPOINTS } from './ws-insights.ts';
import { WS_MEETINGS_ENDPOINTS } from './ws-meetings.ts';
import { WS_OKR_ENDPOINTS } from './ws-okr.ts';
import { WS_ORG_ENDPOINTS } from './ws-org.ts';
import { WS_PEOPLE_ENDPOINTS } from './ws-people.ts';
import { WS_PREFS_ENDPOINTS } from './ws-prefs.ts';
import { WS_REVIEWS_ENDPOINTS } from './ws-reviews.ts';
import { WS_TARGETS_ENDPOINTS } from './ws-targets.ts';
import { WS_TEAM_ENDPOINTS } from './ws-team.ts';
import { WS_VIEWAS_ENDPOINTS } from './ws-viewas.ts';

export const API_ENDPOINTS = {
  ...AUTH_ENDPOINTS,
  ...SESSION_ENDPOINTS,
  ...HEALTH_ENDPOINTS,
  ...TASK_ENDPOINTS,
  ...RECORD_ENDPOINTS,
  ...CYCLE_ENDPOINTS,
  ...TEAM_ENDPOINTS,
  ...SCORECARD_ENDPOINTS,
  // The workspace (docs/dev/workspace.md): API-200 to API-369, each module's table from its own file.
  ...WS_OKR_ENDPOINTS,
  ...WS_TARGETS_ENDPOINTS,
  ...WS_MEETINGS_ENDPOINTS,
  ...WS_FEEDBACK_ENDPOINTS,
  ...WS_REVIEWS_ENDPOINTS,
  ...WS_PEOPLE_ENDPOINTS,
  ...WS_HOME_ENDPOINTS,
  ...WS_ORG_ENDPOINTS,
  ...WS_PREFS_ENDPOINTS,
  ...WS_VIEWAS_ENDPOINTS,
  ...WS_INSIGHTS_ENDPOINTS,
  ...WS_TEAM_ENDPOINTS,
  // The KPI-and-feedback pilot, API-370 to API-413 (pilot.ts, pilot-org.ts, pilot-keka.ts, pilot-notify.ts): served only where PRODUCT is "pilot".
  ...PILOT_ENDPOINTS,
  ...PILOT_ORG_ENDPOINTS,
  ...PILOT_KEKA_ENDPOINTS, // API-403, API-404, API-412 and API-413: the Keka preview, the replay of one event, the pilot's departments and the import
  ...PILOT_NOTIFY_ENDPOINTS, // API-405 to API-411: the inbox, the email settings and the reminders run (P12)
} as const;
export type ApiEndpointId = keyof typeof API_ENDPOINTS;
