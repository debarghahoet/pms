// Sealing free text (08 §12): AES-256-GCM under the year's data key, with the ciphertext bound to the row it belongs
// to, so a value copied to any other row or column fails to open. Only endpoints declared `{ content: true }` have
// the keys. On an empty database the first seal creates the data key.
// `what` names where the value lives: `{ table: 'ws_meeting_note', column: 'body_ct', rowId: note.id }`. Seal and
// open with the same three, so make the row's id before sealing its text. The column's name ends `_ct`.
import { type Aad, open as openEnvelope, seal as sealEnvelope } from '@pms/platform/crypto/content';
import { AppError } from '@pms/platform/errors';
import type { WsContext } from './context.ts';
import { workspaceKeyRing } from './dal/keys.ts';

/** The row and column a sealed value belongs to. */
export interface WsSealedAt {
  readonly table: string;
  readonly column: string;
  readonly rowId: string;
}

const aad = (at: WsSealedAt): Aad => ({ kind: 'row', table: at.table, column: at.column, rowId: at.rowId, version: 1 });

function ring(ctx: WsContext) {
  // A handler bug, not a deployment fault: the endpoint wasn't declared with `{ content: true }`.
  if (ctx.keys === undefined) throw new AppError('INTERNAL', { reason: 'ws_content_keys_not_requested' });
  return workspaceKeyRing(ctx.db, ctx.budget, ctx.keys, ctx.now);
}

/** Seals `text` for the row and column in `what`; store the result in that column. */
export function seal(ctx: WsContext, text: string, what: WsSealedAt): Promise<string> {
  return sealEnvelope(ring(ctx), text, aad(what), ctx.today);
}

/** Opens what `seal` made, with the same `what`. Anything else fails as INTERNAL: it never returns wrong text. */
export function open(ctx: WsContext, ciphertext: string, what: WsSealedAt): Promise<string> {
  return openEnvelope(ring(ctx), ciphertext, aad(what));
}

/** `open` for a nullable column: null stays null. */
export async function openOrNull(ctx: WsContext, ciphertext: string | null, what: WsSealedAt): Promise<string | null> {
  return ciphertext === null ? null : open(ctx, ciphertext, what);
}

/** Seals a JSON value, such as a set of answers. */
export function sealJson(ctx: WsContext, value: unknown, what: WsSealedAt): Promise<string> {
  return seal(ctx, JSON.stringify(value), what);
}

/** Opens what `sealJson` made. The caller checks the shape, with its contract's schema. */
export async function openJson(ctx: WsContext, ciphertext: string, what: WsSealedAt): Promise<unknown> {
  return JSON.parse(await open(ctx, ciphertext, what)) as unknown;
}
