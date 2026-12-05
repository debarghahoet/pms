// The identity provider behind sign-in (08 §8.2, §8.4), as a port: the sign-in flow is built and tested against a
// fake, and Google's adapter (the token exchange through platform/net and jose's JWKS check) plugs in unchanged.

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
  /** `step_up` adds §8.4's claims request for `auth_time` and `amr`. */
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
  readonly authTime: number | null;
  readonly amr: readonly string[] | null;
}

export interface IdentityProvider {
  /** Where the browser signs in: `prompt=select_account`, the `hd` hint, PKCE S256 (§8.2); §8.4's claims for step-up. */
  authorizationUrl(req: AuthorizationRequest, cfg: IdentityConfig): string;
  /**
   * The verified claims for an authorization code, or null when the token fails verification. Throws
   * UPSTREAM_UNAVAILABLE when the provider can't be reached.
   */
  exchange(code: string, verifier: string, cfg: IdentityConfig): Promise<IdentityClaims | null>;
}
