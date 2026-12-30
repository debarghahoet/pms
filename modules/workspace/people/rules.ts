// The rules the people module's writes share: who may write, which work addresses may be added, how a refusal reaches
// the screen, and the one batch that carries a guard (`wsWrite` has no slot for it).
//
// A refusal the screen has to word (the address is taken, a manager would sit below the person, the last admin) is an
// AppError whose client-visible `details.refusal` names it, so each line of a bulk add can say why it failed. Nothing
// personal is in a refusal: a name of the reason, never a value.
import { guardExists, runBatch, type Guard } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import { type ProvisionRefusal } from '@pms/access';
import { allowedDomains, onCompanyDomain } from '../core/domains.ts';
import { forbidden, type Stmt, type WsContext, type WsGuard, type WsRow } from '../core/index.ts';

export { allowedDomains };

/** The refusals a screen words. Anything else the server says is generic. */
export type PeopleRefusal =
  | ProvisionRefusal
  | 'manager_self'
  | 'manager_below'
  | 'person_deactivated'
  | 'person_active'
  | 'person_suspended'
  | 'deactivate_self'
  | 'last_admin'
  | 'bootstrap_admin'
  | 'not_invited'
  | 'email_locked'
  | 'no_company_address'
  | 'department_name_taken'
  | 'parent_not_found'
  | 'parent_cycle'
  | 'head_not_found';

/** An admin-only endpoint refuses everyone else. They may see the directory, so this is FORBIDDEN, not NOT_FOUND. */
export function requireAdmin(ctx: WsContext): void {
  if (!ctx.actor.isAdmin) throw forbidden('people_admin_only');
}

const FIELD_OF: Readonly<Record<string, string>> = {
  email_invalid: 'workEmail',
  email_domain_not_allowed: 'workEmail',
  email_locked: 'workEmail',
  email_in_use: 'workEmail',
  company_code_invalid: 'companyCode',
  company_code_in_use: 'companyCode',
  company_code_reserved: 'companyCode',
  name_invalid: 'displayName',
  designation_invalid: 'designation',
  joining_date_invalid: 'joinedOn',
  department_not_found: 'departmentId',
  manager_not_found: 'managerId',
  role_invalid: 'isAdmin',
  manager_self: 'managerId',
  manager_below: 'managerId',
  department_name_taken: 'name',
  parent_not_found: 'parentId',
  parent_cycle: 'parentId',
  head_not_found: 'headPersonId',
};

/**
 * 400 naming the field and the reason; 409 CONFLICT_DUPLICATE for a name that is taken (an address, a department) and
 * CONFLICT_STATE for a state that does not allow it. `field` overrides the default field for the refusal (a manager
 * named by address is `managerEmail`, not `managerId`).
 */
export function refusal(reason: PeopleRefusal, options: { readonly field?: string } = {}): AppError {
  const field = options.field ?? FIELD_OF[reason];
  const details = { refusal: reason, ...(field === undefined ? {} : { fields: [field] }) };
  if (reason === 'email_in_use' || reason === 'company_code_in_use' || reason === 'department_name_taken') return new AppError('CONFLICT_DUPLICATE', { details, reason });
  if (field !== undefined) return new AppError('VALIDATION_FAILED', { details, reason });
  return new AppError('CONFLICT_STATE', { details, reason });
}

/**
 * Whether the address is on a company domain: only such a person can sign in, and only they are emailed (owner, 30 Dec).
 * Every mail path asks here.
 */
export function hasCompanyAddress(env: Readonly<Record<string, unknown>>, email: string): boolean {
  return allowedDomains(env).includes(email.slice(email.lastIndexOf('@') + 1).toLowerCase());
}

/**
 * Passes while some other admin could still sign in today: holds hr_admin today, has not left, is not suspended, has
 * joined (a joining date still ahead is refused at sign-in), has a company address (no other can sign in), and their sign-in
 * link is not disabled. A batch that removes an admin carries this, so two admins removed at the same moment cannot leave none.
 */
const ANOTHER_ADMIN = `SELECT 1 FROM role_grant g JOIN person a ON a.id = g.person_id
      WHERE g.role = 'hr_admin' AND g.state = 'active' AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today)
        AND g.person_id <> :p AND a.status IN ('active','on_notice') AND a.suspended = 0 AND (a.exited_on IS NULL OR a.exited_on >= :today)
        AND a.joined_on IS NOT NULL AND a.joined_on <= :today
        AND ${onCompanyDomain('a.work_email')}
        AND NOT EXISTS (SELECT 1 FROM identity_link l WHERE l.person_id = a.id AND l.state = 'disabled')`;

const anotherAdminParams = (ctx: WsContext, personId: string) => ({ p: personId, today: ctx.today, domains: JSON.stringify(allowedDomains(ctx.env)) });

export function anotherAdminGuard(ctx: WsContext, personId: string): Guard {
  return guardExists(ctx.db, 'last_admin', ANOTHER_ADMIN, anotherAdminParams(ctx, personId));
}

/** The same rule as a guard for `wsWrite`'s `guards`, refused as `last_admin`. */
export const anotherAdminOk = (ctx: WsContext, personId: string): WsGuard => ({
  ok: `EXISTS (${ANOTHER_ADMIN})`,
  params: anotherAdminParams(ctx, personId),
  error: () => refusal('last_admin'),
});

/** `wsWrite`, with a guard. The batch fails whole, naming the guard, when its precondition no longer holds. */
export async function guardedWrite(
  ctx: WsContext,
  guard: Guard | undefined,
  changes: readonly Stmt[],
  options: { readonly audit: readonly Stmt[]; readonly reads?: readonly Stmt[] },
): Promise<readonly (readonly WsRow[])[]> {
  try {
    const out = await runBatch(
      ctx.db,
      { ...(guard === undefined ? {} : { guard }), changes, audit: options.audit, outbox: [], reads: options.reads ?? [] },
      { budget: ctx.budget },
    );
    return out.replayed ? [] : out.reads.map((r) => r.results as WsRow[]);
  } catch (e) {
    // The guard's name becomes the refusal the screen words.
    if (e instanceof AppError && e.code === 'CONFLICT_STATE' && e.details?.guard === 'last_admin') throw refusal('last_admin');
    throw e;
  }
}
