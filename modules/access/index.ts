// Public interface of the access module (08 §2.1, §8; WI-LL-08, WI-LL-55). Other code imports only this file.
// Spine, layer 2: sessions, sign-in and the statements other modules' batches use to end sessions.
export { UNKNOWN_IP_PREFIX, ipPrefix, uaHash } from './engine/client.ts';
export { ineligibility, type Ineligible, type PersonState } from './engine/eligibility.ts';
export { type Persona, type PersonaDirectory, personaDirectory, PERSONA_TEAMS, type PersonaTeam, PROPOSED_PERSONAS } from './engine/personas.ts';
export { codeMatches, isSessionId, newSessionId, sessionIdHash, sha256Hex } from './engine/secrets.ts';
export {
  ABSOLUTE_MS,
  IDLE_PRIVILEGED_S,
  IDLE_STANDARD_S,
  MAX_SESSIONS,
  SESSION_VIA,
  type SessionPrincipal,
  type SessionVia,
  STEP_UP_MS,
  TOUCH_AFTER_MS,
} from './engine/session.ts';
export { endSessionsStmt, exitedSessionsStmt, loadPrincipal, type RequestOrigin, signOut } from './dal/session.ts';
export { sessionView } from './dal/view.ts';
