// A record as the policy's view lets its reader see it (08 §6.5, LL-28): `metadata` carries no content field at all;
// `full` adds the form, the current version, the author's draft and carried items, the acknowledgement note, the
// versions and the "Visible to" line. The shapes are @pms/contracts' (AG-03); a route parses nothing back.
import type { ActionItem, Answer, RecordFull, RecordView } from '@pms/contracts/api';
import type { Audience } from '@pms/contracts/config';
import { AppError } from '@pms/platform/errors';
import type { IsoInstant } from '@pms/platform/time';
import type { DraftContent } from './content.ts';
import type { CheckinDefinition } from './engine/definition.ts';
import type { RecordRow } from './dal/facts.ts';
import type { AckRow, AudienceRow, ItemWithText, VersionRow } from './dal/view.ts';

export type RecordMetadata = Extract<RecordView, { view: 'metadata' }>;
type PersonRef = RecordFull['subject'];
type VersionSummary = RecordFull['versions'][number];
type VisibleTo = RecordFull['visibleTo'];

/** Display names by person id; a name missing is a data fault (every person has one). */
export function personRef(names: ReadonlyMap<string, string>, id: string): PersonRef {
  const displayName = names.get(id);
  if (displayName === undefined) throw new AppError('INTERNAL', { reason: 'record_person_missing' });
  return { id, displayName };
}

/** What every reader of the record sees (06 §7.1 metadata). */
function common(r: RecordRow, def: CheckinDefinition, names: ReadonlyMap<string, string>, ack: AckRow | null): Omit<RecordMetadata, 'view'> {
  return {
    id: r.id,
    kind: r.kind as RecordMetadata['kind'],
    state: r.state,
    programme: { id: r.programmeId, title: def.programmeTitle },
    cycleId: r.cycleId,
    assignmentId: r.assignmentId,
    componentKey: r.componentKey,
    subject: personRef(names, r.subjectPersonId),
    author: personRef(names, r.authorPersonId),
    onBehalfOf: r.delegation === null ? null : personRef(names, r.delegation.delegatorPersonId),
    recordOn: r.recordOn,
    currentSeq: r.currentSeq,
    version: r.version,
    concernFlag: r.concernFlag,
    ack: { state: r.ackState, dueOn: r.ackDueOn, acknowledgedAt: ack?.acknowledgedAt ?? null },
    firstSubmittedAt: r.firstSubmittedAt,
  };
}

export function metadataView(r: RecordRow, def: CheckinDefinition, names: ReadonlyMap<string, string>, ack: AckRow | null): RecordMetadata {
  return { view: 'metadata', ...common(r, def, names, ack) };
}

/** An item with its opened text. */
export function actionItemView(i: ItemWithText, text: string): ActionItem {
  return {
    id: i.id,
    text,
    owner: i.owner,
    dueOn: i.dueOn,
    state: i.state,
    carriedCount: i.carriedCount,
    originRecordId: i.originRecordId,
    createdOn: i.createdOn,
  };
}

export function versionSummary(v: VersionRow, names: ReadonlyMap<string, string>): VersionSummary {
  return {
    seq: v.seq,
    submittedAt: v.submittedAt,
    submittedBy: personRef(names, v.submittedBy),
    onBehalfOf: v.onBehalfOf === null ? null : personRef(names, v.onBehalfOf),
    amendReasonCode: v.amendReasonCode as VersionSummary['amendReasonCode'],
  };
}

const RELATION: Readonly<Record<AudienceRow['relation'], VisibleTo[number]['relation']>> = {
  primary_manager: 'manager',
  delegate: 'delegate',
  department_head: 'department_head',
  skip_level: 'skip_level',
};

/**
 * 09 §3.6's "Visible to" line (AZ-41): who reads the content once it is shared, from the same audiences the policy
 * uses, in the template's order (the subject, manager, delegate, department head, skip-level), each person named once.
 * A draft's line is the same: the screen adds "you, while it's a draft".
 */
export function visibleTo(r: RecordRow, audiences: readonly Audience[], names: ReadonlyMap<string, string>, rows: readonly AudienceRow[]): VisibleTo {
  const listed = new Set<string>(audiences);
  const out: VisibleTo[number][] = [];
  const named = new Set<string>();
  const add = (entry: VisibleTo[number]) => {
    if (named.has(entry.person.id) || out.length >= 20) return;
    named.add(entry.person.id);
    out.push(entry);
  };
  if (listed.has('self')) add({ relation: 'subject', person: personRef(names, r.subjectPersonId), until: null, department: null });
  for (const relation of ['primary_manager', 'delegate', 'department_head', 'skip_level'] as const) {
    if (!listed.has(relation)) continue;
    for (const row of rows.filter((x) => x.relation === relation)) {
      add({ relation: RELATION[relation], person: { id: row.personId, displayName: row.displayName }, until: row.until, department: row.unit });
    }
  }
  return out;
}

export interface FullParts {
  readonly current: { readonly seq: number; readonly answers: readonly Answer[]; readonly actionItems: readonly ActionItem[] } | null;
  readonly draft: (DraftContent & { readonly savedAt: IsoInstant }) | null;
  readonly carried: readonly ActionItem[];
  readonly ackNote: string | null;
  readonly versions: readonly VersionRow[];
  readonly audience: readonly AudienceRow[];
}

export function fullView(r: RecordRow, def: CheckinDefinition, names: ReadonlyMap<string, string>, ack: AckRow | null, p: FullParts): RecordFull {
  return {
    view: 'full',
    ...common(r, def, names, ack),
    form: def.form,
    current: p.current === null ? null : { seq: p.current.seq, answers: [...p.current.answers], actionItems: [...p.current.actionItems] },
    draft: p.draft === null ? null : { recordOn: r.recordOn, answers: [...p.draft.answers], actionItems: [...p.draft.actionItems], savedAt: p.draft.savedAt },
    carriedActionItems: [...p.carried],
    ackNote: p.ackNote,
    versions: p.versions.map((v) => versionSummary(v, names)),
    visibleTo: visibleTo(r, def.audiences, names, p.audience),
  };
}
