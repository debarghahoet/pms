// Check-in content (08 §12.2, D75): what is sealed, under which AAD, and the JSON inside. The shapes are the seed's
// (db/seed/checkins.ts), so its records open here:
// - a version: the answers keyed by question id, plus the ids of the action items it lists under the form's
//   action-items question id, e.g. `{ conversation_date, pointers, concern_flag: { raised, note? }, action_items: [ids] }`;
// - a draft: the same answers, plus the draft's action items as the API sends them (`ActionItemInput`), since a
//   draft's new items have no rows yet. The seed's drafts hold only answers.
// An amend's optional note is content too and has no column, so it rides in its version under `_amend_note`, a key
// no question id can take (`Key` starts with a letter).
import { type ActionItemInput, ActionItemInput as ActionItemInputSchema, type Answer } from '@pms/contracts/api';
import type { Form } from '@pms/contracts/config';
import { readAnswers, storeAnswers } from '@pms/form';
import { type Aad, type KeyRing, open, seal } from '@pms/platform/crypto/content';
import { AppError } from '@pms/platform/errors';
import type { IsoDate } from '@pms/platform/time';

/** §12.2: `record|draft_ct|<id>|<version>`, the row's version after the save (re-sealed by every autosave). */
export const draftAad = (recordId: string, version: number): Aad => ({ kind: 'row', table: 'record', column: 'draft_ct', rowId: recordId, version });
/** §12.2: `record_version|content_ct|<recordId>|<seq>`. */
export const versionAad = (recordId: string, seq: number): Aad => ({ kind: 'row', table: 'record_version', column: 'content_ct', rowId: recordId, version: seq });
/** §12.2: `action_item|text_ct|<id>|1`: the text never changes; a new text is a new item. */
export const itemTextAad = (itemId: string): Aad => ({ kind: 'row', table: 'action_item', column: 'text_ct', rowId: itemId, version: 1 });
/** §12.2: `acknowledgement|comment_ct|<id>|1`. */
export const ackNoteAad = (ackId: string): Aad => ({ kind: 'row', table: 'acknowledgement', column: 'comment_ct', rowId: ackId, version: 1 });

export const AMEND_NOTE_KEY = '_amend_note';

/** A data fault: content that doesn't open or doesn't parse never reaches a client (§15.3). */
function fault(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

async function openObject(ring: KeyRing, envelope: string, aad: Aad): Promise<Record<string, unknown>> {
  const value: unknown = JSON.parse(await open(ring, envelope, aad));
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw fault('record_content_shape');
  return value as Record<string, unknown>;
}

export interface VersionContent {
  readonly answers: readonly Answer[];
  /** The action items the version lists, in its order. */
  readonly itemIds: readonly string[];
  readonly amendNote: string | null;
}

export async function sealVersion(ring: KeyRing, form: Form, recordId: string, seq: number, on: IsoDate, c: VersionContent): Promise<string> {
  const content: Record<string, unknown> = storeAnswers(c.answers);
  const items = form.questions.find((q) => q.type === 'action_items');
  if (items) content[items.id] = c.itemIds;
  if (c.amendNote !== null) content[AMEND_NOTE_KEY] = c.amendNote;
  return seal(ring, JSON.stringify(content), versionAad(recordId, seq), on);
}

export async function openVersion(ring: KeyRing, form: Form, recordId: string, seq: number, envelope: string): Promise<VersionContent> {
  const content = await openObject(ring, envelope, versionAad(recordId, seq));
  const answers = readAnswers(form, content);
  const items = form.questions.find((q) => q.type === 'action_items');
  const itemIds = items === undefined ? [] : (content[items.id] ?? []);
  const note = content[AMEND_NOTE_KEY] ?? null;
  if (answers === null || !Array.isArray(itemIds) || !itemIds.every((i) => typeof i === 'string') || (note !== null && typeof note !== 'string')) {
    throw fault('record_version_content_shape');
  }
  return { answers, itemIds, amendNote: note };
}

export interface DraftContent {
  readonly answers: readonly Answer[];
  readonly actionItems: readonly ActionItemInput[];
}

export async function sealDraft(ring: KeyRing, form: Form, recordId: string, version: number, on: IsoDate, d: DraftContent): Promise<string> {
  const content: Record<string, unknown> = storeAnswers(d.answers);
  const items = form.questions.find((q) => q.type === 'action_items');
  if (items && d.actionItems.length > 0) content[items.id] = d.actionItems;
  return seal(ring, JSON.stringify(content), draftAad(recordId, version), on);
}

export async function openDraft(ring: KeyRing, form: Form, recordId: string, version: number, envelope: string): Promise<DraftContent> {
  const content = await openObject(ring, envelope, draftAad(recordId, version));
  const answers = readAnswers(form, content);
  const items = form.questions.find((q) => q.type === 'action_items');
  const raw = items === undefined ? [] : (content[items.id] ?? []);
  const parsed = Array.isArray(raw) ? raw.map((i) => ActionItemInputSchema.safeParse(i)) : null;
  if (answers === null || parsed === null || parsed.some((p) => !p.success)) throw fault('record_draft_content_shape');
  return { answers, actionItems: parsed.flatMap((p) => (p.success ? [p.data] : [])) };
}

export const sealItemText = (ring: KeyRing, itemId: string, text: string, on: IsoDate) => seal(ring, text, itemTextAad(itemId), on);
export const openItemText = (ring: KeyRing, itemId: string, envelope: string) => open(ring, envelope, itemTextAad(itemId));
export const sealAckNote = (ring: KeyRing, ackId: string, note: string, on: IsoDate) => seal(ring, note, ackNoteAad(ackId), on);
export const openAckNote = (ring: KeyRing, ackId: string, envelope: string) => open(ring, envelope, ackNoteAad(ackId));
