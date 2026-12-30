// Who may do what to a person's KPIs (decision P1): the person; their direct manager (the reporting line), who assigns and rates;
// the managers above, who may see; admins, who may see. Anyone else has no basis to know a KPI exists: NOT_FOUND, never FORBIDDEN.
import { isManagerOf, managerOf, notFound, type WsContext } from '@pms/workspace';

export interface KpiAccess {
  /** The viewer is the person. */
  readonly self: boolean;
  /** The viewer is the person's current direct manager. */
  readonly direct: boolean;
  /** The viewer is above the person on the reporting line (the direct manager included). */
  readonly chain: boolean;
  /** The viewer is above the person's direct manager, or an admin: may see, may not assign or rate. */
  readonly sees: boolean;
}

/** What the signed-in person is to `personId`, in at most two queries; null when they have no basis to know of the person's KPIs. */
export async function accessTo(ctx: WsContext, personId: string): Promise<KpiAccess | null> {
  if (personId === ctx.actor.personId) return { self: true, direct: false, chain: false, sees: true };
  const chain = await isManagerOf(ctx, ctx.actor.personId, personId);
  const direct = chain && (await managerOf(ctx, personId)) === ctx.actor.personId;
  if (!chain && !ctx.actor.isAdmin) return null;
  return { self: false, direct, chain, sees: true };
}

/** `accessTo`, or NOT_FOUND. */
export async function requireAccess(ctx: WsContext, personId: string): Promise<KpiAccess> {
  const access = await accessTo(ctx, personId);
  if (access === null) throw notFound('kpi_person_unknown');
  return access;
}
