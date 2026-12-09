// What every workspace handler gets (docs/dev/workspace.md): the request's database, clock and query budget, who is
// asking, and the Worker's configuration. Handlers take nothing else from the request and never see Hono.
import type { AuditContext } from '@pms/audit';
import type { ContentKeys } from '@pms/platform/crypto/content';
import type { Budget } from '@pms/platform/quota';
import type { IsoDate, IsoInstant } from '@pms/platform/time';

/** The signed-in person. */
export interface WsActor {
  readonly personId: string;
  /** Holds the hr_admin role today, as the session loaded it. */
  readonly isAdmin: boolean;
  /** Their pseudonymous reference for the audit trail; null for a person created without one. */
  readonly personRef: string | null;
}

/** The admin behind a request made while viewing as someone else. */
export interface WsViewAs {
  readonly adminPersonId: string;
  /** The admin's reference, the audit actor of ending the viewing. */
  readonly adminPersonRef: string;
  readonly adminDisplayName: string;
  readonly startedAt: IsoInstant;
  readonly expiresAt: IsoInstant;
}

export interface WsContext {
  readonly db: D1Database;
  /** The request's one instant: use it for every check and every timestamp written. */
  readonly now: IsoInstant;
  /** `now` as a business date (IST), for `_on` columns and validity dates. */
  readonly today: IsoDate;
  /** At most 20 queries a request; a batch counts as one. Every helper here counts against it. */
  readonly budget: Budget;
  /**
   * `actor` is the person the app is shown as. When an admin views as someone (API-347), `actor` IS that person: their
   * roles, their `isAdmin`, their data. Then `viewAs` names the admin, and the request is view-only.
   *
   * FOR MODULE AUTHORS: when `ctx.viewAs` is set, never return a private one-on-one note, and never return the
   * viewed person's own 360 answers (what they wrote about others, or drafted): the product promises employees that
   * private notes are theirs alone and that anonymous feedback stays anonymous, and an admin looking in must not be able
   * to break either promise. Return what any other viewer without that basis would get, or leave the field empty. The
   * adapter already refuses every write (403) except ending the viewing, so a handler needs no check for that; write
   * `if (isViewOnly(ctx)) …` only to hold content back from a read. A 360 summary written for the viewed person is
   * theirs to see, but a reviewer's identity is never in it, for anyone.
   */
  readonly viewAs?: WsViewAs;
  readonly actor: WsActor;
  /** The Worker's bindings, read-only, for optional configuration. A missing value is `undefined`: check it. */
  readonly env: Readonly<Record<string, unknown>>;
  /** The deployment's origin, such as `https://app.synthetic.example`, for links in messages. No trailing slash. */
  readonly appOrigin: string;
  /** The content keys. Present only for an endpoint declared with `content: true`; `seal` and `open` need them. */
  readonly keys?: ContentKeys;
  /** Where the request came from, for audit events. */
  readonly request: AuditContext;
}

/** True while an admin views as someone else: the request is a read, and private content must stay out of its answer. */
export function isViewOnly(ctx: Pick<WsContext, 'viewAs'>): boolean {
  return ctx.viewAs !== undefined;
}
