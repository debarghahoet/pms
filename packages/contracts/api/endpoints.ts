// The catalogue so far, by 08 §7.3 id. Each group of endpoints adds its record here, except staging's persona sign-in
// (PERSONA_ENDPOINTS, persona.ts), which the route registry adds only on staging with its secret (08 §A4.1a).
import { AUTH_ENDPOINTS } from './auth.ts';
import { CYCLE_ENDPOINTS } from './cycles.ts';
import { HEALTH_ENDPOINTS } from './health.ts';
import { RECORD_ENDPOINTS } from './records.ts';
import { SESSION_ENDPOINTS } from './session.ts';
import { SCORECARD_ENDPOINTS } from './scorecards.ts';
import { TASK_ENDPOINTS } from './tasks.ts';
import { TEAM_ENDPOINTS } from './team.ts';

export const API_ENDPOINTS = {
  ...AUTH_ENDPOINTS,
  ...SESSION_ENDPOINTS,
  ...HEALTH_ENDPOINTS,
  ...TASK_ENDPOINTS,
  ...RECORD_ENDPOINTS,
  ...CYCLE_ENDPOINTS,
  ...TEAM_ENDPOINTS,
  ...SCORECARD_ENDPOINTS,
} as const;
export type ApiEndpointId = keyof typeof API_ENDPOINTS;
