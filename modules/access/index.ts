// Public interface of the access module (08 §2.1, §8; WI-LL-08, WI-LL-55). Other code imports only this file.
// Spine, layer 2: sessions, sign-in and the statements other modules' batches use to end sessions.
export { UNKNOWN_IP_PREFIX, ipPrefix, uaHash } from './engine/client.ts';
export { ineligibility, type Ineligible, type PersonState } from './engine/eligibility.ts';
export { isPersonaCode, listedPersonas, type Persona, type PersonaDirectory, personaDirectory, personaEmails } from './engine/personas.ts';
export { codeMatches, isSessionId, newSessionId, sessionIdHash, sha256Hex } from './engine/secrets.ts';
export {
  ABSOLUTE_MS,
  IDLE_PRIVILEGED_S,
  IDLE_STANDARD_S,
  MAX_SESSIONS,
  type SessionPrincipal,
  type SessionVia,
  type ViewAs,
  STEP_UP_MS,
  TOUCH_AFTER_MS,
} from './engine/session.ts';
export { endSessionsStmt, exitedSessionsStmt, loadPrincipal, type RequestOrigin, signOut } from './dal/session.ts';
export { sessionView } from './dal/view.ts';
export {
  employeeNumberOf,
  googleSignIn,
  googleStepUp,
  personaSignIn,
  personaPersonId,
  workEmailOf,
  type PersonaSignInResult,
  personaStepUp,
  type SignInContext,
  type SignInRefusal,
  type SignInResult,
} from './dal/signin.ts';
export {
  bootstrapAdmins,
  EMPLOYMENT_TYPES,
  type EmploymentType,
  ensureBootstrapAdmin,
  normalEmail,
  type ProvisionAlso,
  type ProvisionContext,
  type ProvisionPersonInput,
  type ProvisionRefusal,
  type ProvisionResult,
  type ProvisionRole,
  provisionPerson,
  validEmail,
} from './dal/provision.ts';
export type { AuthMode, AuthorizationRequest, IdentityClaims, IdentityConfig, IdentityProvider } from './engine/identity.ts';
export { GOOGLE_AUTHORIZE_URL, GOOGLE_KEYS_URL, GOOGLE_TOKEN_URL, googleAuthorizationUrl, googleIdentity, type GoogleIdentityOptions } from './engine/google.ts';
export {
  AUTH_STATE_MS,
  type AuthState,
  claimsRefusal,
  type ClaimsRefusal,
  cookieKey,
  newAuthRequest,
  openAuthState,
  pkceChallenge,
  sealAuthState,
} from './engine/oidc.ts';
