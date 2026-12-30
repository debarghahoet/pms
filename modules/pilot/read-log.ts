// Logged reads of written content (owner, 30 Dec; docs/dev/pilot.md): HR admins read all written content in the pilot, and every
// read beyond the person and their direct manager is logged. Every handler that answers with opened (`*_ct`) content calls
// `logContentRead` before it answers. A KPI's title, levels and counts are not written content.
import { contentReadAudit, type WsContentRead, type WsContext, wsWrite } from '@pms/workspace';

export type ContentKind = 'pilot_self_feedback' | 'pilot_kpi_description' | 'pilot_kpi_note' | 'pilot_kpi_rating';

/** What the signed-in person is to the subject. */
export interface ReadRelation {
  /** The subject's current direct manager. */
  readonly direct: boolean;
  /** Above the subject on the reporting line. */
  readonly chain: boolean;
}

/**
 * Why the read is logged, or null when it is not. Under view-as the reader is the admin, whatever the person viewed is to the
 * subject, so it is checked first; only the admin's own content is theirs to read unlogged. Otherwise the subject and their
 * direct manager are not logged, and anyone else reads as a manager further up (`chain`) or else as an HR admin.
 */
function basisOf(ctx: WsContext, subjectPersonId: string, relation: ReadRelation): WsContentRead['basis'] | null {
  if (ctx.viewAs !== undefined) return ctx.viewAs.adminPersonId === subjectPersonId ? null : 'view_as';
  if (ctx.actor.personId === subjectPersonId || relation.direct) return null;
  return relation.chain ? 'chain' : 'admin';
}

/** Records the read of `kinds` of `subjectPersonId`'s written content, if it is one that is logged; a failure fails the request. */
export async function logContentRead(ctx: WsContext, subjectPersonId: string, relation: ReadRelation, kinds: readonly ContentKind[]): Promise<void> {
  const basis = basisOf(ctx, subjectPersonId, relation);
  if (basis === null || kinds.length === 0) return;
  await wsWrite(ctx, [], { audit: contentReadAudit(ctx, { subjectPersonId, kinds, basis }) });
}
