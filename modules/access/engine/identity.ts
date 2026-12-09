// The identity provider behind sign-in (08 §8.2, §8.4), as a port: the sign-in flow is built and tested against a
// fake, and Google's adapter (./google.ts: the token exchange through platform/net and jose's key check) plugs in.
import type { Budget } from '@pms/platform/quota';

export type AuthMode = 'login' | 'step_up';

/** What the adapter needs from configuration; the route builds it from `env` per request. */
export interface IdentityConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  /** `APP_ORIGIN` + `/auth/callback`: the redirect the OAuth client registers (§A4.1, T-046). */
  readonly redirectUri: string;
  /** AZ-08's allow-list (`ALLOWED_HD`, comma-separated). */
  readonly hostedDomains: readonly string[];
}

export interface AuthorizationRequest {
  readonly state: string;
  readonly nonce: string;
  /** The S256 PKCE challenge for the verifier sealed in `__Host-pms_auth` (§8.1). */
  readonly codeChallenge: string;
  /** `step_up` asks for a sign-in no older than a privileged person's 12 hours, which also asks for `auth_time`. */
  readonly mode: AuthMode;
}

/**
 * The claims sign-in uses, from an ID token whose signature, issuer, audience and age the adapter has verified
 * (§8.2's jwtVerify). The flow checks the rest itself: nonce, `email_verified`, `hd`, and step-up's freshness.
 */
export interface IdentityClaims {
  readonly sub: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly hd: string | null;
  readonly nonce: string | null;
  /** Seconds since the epoch. */
  readonly iat: number;
  /** Null when the token has none: Google sends `auth_time` only when the request carried `max_age`. */
  readonly authTime: number | null;
  /** Null when the token has none, which is the usual case with Google. An absent claim is never an empty list. */
  readonly amr: readonly string[] | null;
  /** The account's display name (`profile` scope), or null. Used once, for a person who has no name yet. */
  readonly name: string | null;
}

export interface IdentityProvider {
  /** Where the browser signs in: `prompt=select_account`, the `hd` hint, PKCE S256 (§8.2); §8.4's claims for step-up. */
  authorizationUrl(req: AuthorizationRequest, cfg: IdentityConfig): string;
  /**
   * The verified claims for an authorization code, or null when the provider refuses the code or the token fails
   * verification. Throws UPSTREAM_UNAVAILABLE when the provider can't be reached. Its calls out count against `budget`.
   */
  exchange(code: string, verifier: string, cfg: IdentityConfig, budget: Budget): Promise<IdentityClaims | null>;
}
