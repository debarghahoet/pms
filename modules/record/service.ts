// Check-ins (WI-LL-15; 08 §5.4, §A4.10): start, autosave, discard, submit, amend, acknowledge, read, versions and
// the subject's own action items (API-010, API-012, API-014 to API-020). Each write reads its facts in one batch,
// decides (engine/), seals its content and runs one batch in LL-01's order; each read of content runs in the batch
// that audits it (LL-27). An audited write's retry with the same Idempotency-Key answers with the record as it now
// stands, before any other check (§7.1), so a replayed submit never meets its own stale If-Match.
import type { AcknowledgeBody, ActionItem, AmendBody, DraftBody, RecordVersion, RecordView } from '@pms/contracts/api';
import { type AuditAction, type AuditContext, type AuditEvent, auditInsert, isAuditAction } from '@pms/audit';
import { actionItemsQuestion, checkAnswers } from '@pms/form';
import type { ContentKeys, KeyRing } from '@pms/platform/crypto/content';
import { type BatchPlan, guardError, type Idempotency, readBatch, runBatch, type Stmt } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import type { Budget } from '@pms/platform/quota';
import { type IsoDate, type IsoInstant, istDate } from '@pms/platform/time';
import { approvedCompanySettingsRead, type CompanySettingsCache, type CompanySettingsRow, createCompanySettingsLoader } from '@pms/programme';
import { assignmentEvent, assignmentReleased, assignmentStarted, assignmentSubmitted } from '@pms/workflow';
import { openAckNote, openDraft, openItemText, openVersion, sealAckNote, sealDraft, sealItemText, sealVersion } from './content.ts';
import {
  type AssignmentRow,
  assignmentOf,
  assignmentRead,
  carriedRead,
  idsOf,
  itemOf,
  itemRead,
  type RecordRow,
  recordOf,
  recordRead,
  relationsOf,
  relationsRead,
  replayOf,
  replayRead,
} from './dal/facts.ts';
import { requestKeyRing } from './dal/keys.ts';
import { sharedNotification } from './dal/outbox.ts';
import {
  ackOf,
  ackRead,
  audienceOf,
  audienceRead,
  draftOf,
  draftRead,
  type ItemWithText,
  itemsByIdRead,
  itemsOf,
  itemsRead,
  peopleOf,
  peopleRead,
  versionsOf,
  versionsRead,
} from './dal/view.ts';
import {
  acknowledgeGuard,
  acknowledgementInsert,
  amendGuard,
  draftDiscard,
  draftGuard,
  draftSave,
  itemDone,
  itemInserts,
  itemsCarry,
  itemsClose,
  type ItemToInsert,
  ownItemGuard,
  recordAcknowledged,
  recordAmend,
  recordInsert,
  recordSubmit,
  type Shared,
  startGuard,
  submitGuard,
  versionInsert,
} from './dal/writes.ts';
import { assertMayWrite, type Basis, knowsSubject, type ReadAccess, type RecordFacts, readAccess, refusal, type Relations, startBasis, type WriteAction } from './engine/authorize.ts';
import { type CheckinDefinition, checkinDefinition } from './engine/definition.ts';
import { ackDueDays, ackDueOn, amendItemIssues, amendReasonError, type Issue, planItems, recordOnIssues, validationFailed, windowOpen } from './engine/rules.ts';
import { actionItemView, fullView, metadataView, versionSummary } from './view.ts';

/** The signed-in person: their id, and their pseudonymous `person_ref` for the audit (AZ-105). */
export interface RecordActor {
  readonly personId: string;
  readonly personRef: string;
}

/** One request's world: its database, budget and clock (LL-05, LL-13), principal, audit context and the isolate's keys. */
export interface CheckinContext {
  readonly db: D1Database;
  readonly budget: Budget;
  readonly now: IsoInstant;
  readonly actor: RecordActor;
  readonly audit: AuditContext;
  readonly keys: ContentKeys;
}

/** A write's answer, and whether it is a retry's (`Idempotency-Replayed: true`, §7.1). */
export interface Written<T> {
  readonly value: T;
  readonly replayed: boolean;
}

/**
 * API-010's audit action. 08 names none; the audit allow-list (modules/outputs/audit) must gain it before the route
 * can write: until then API-010 fails closed (INTERNAL) and changes nothing. Tests pass a stand-in.
 */
export const ITEM_STATUS_ACTION = 'action_item.status';

const settingsCache: CompanySettingsCache = new Map();

const today = (ctx: CheckinContext): IsoDate => istDate(ctx.now);
const idemOf = (ctx: CheckinContext, key: string): Idempotency => ({ actorRef: ctx.actor.personRef, key });

function notFound(reason: string): AppError {
  return new AppError('NOT_FOUND', { reason });
}

/** 409 CONFLICT_STALE with the record's current version and state (§7.1, §7.2): metadata only. */
function stale(r: RecordRow): AppError {
  return new AppError('CONFLICT_STALE', { details: { version: r.version, state: r.state }, reason: 'if_match' });
}

function factsOf(r: RecordRow): RecordFacts {
  return {
    state: r.state,
    subjectPersonId: r.subjectPersonId,
    authorPersonId: r.authorPersonId,
    programmeId: r.programmeId,
    recordOn: r.recordOn,
    delegatorPersonId: r.delegation?.delegatorPersonId ?? null,
  };
}

function settingsRows(result: D1Result | undefined): CompanySettingsRow[] {
  return ((result?.results ?? []) as Record<string, string | number | null>[]).map((x) => ({
    id: x.id as string,
    seq: x.seq as number,
    schemaVersion: x.schema_version as number,
    valuesJson: x.values_json as string,
    state: x.state as CompanySettingsRow['state'],
    effectiveFromOn: x.effective_from_on as string | null,
  }));
}

/** CFG-001 from the cycle's pinned Company settings (13 §2.2): content seals under its row's year's key. */
async function yearStartMonth(rows: readonly CompanySettingsRow[], pinnedId: string | null, on: IsoDate): Promise<number> {
  const loader = createCompanySettingsLoader({ versions: async () => rows }, settingsCache);
  const version = pinnedId === null ? await loader.inForceOn(on) : await loader.pinned(pinnedId);
  return version.settings.calendar.performanceYearStartMonth;
}

/** A ring for opening only: sealing needs the pinned year start, which a read doesn't load. */
function openingRing(ctx: CheckinContext): KeyRing {
  const ring = requestKeyRing(ctx.db, ctx.budget, ctx.keys, 1, ctx.now);
  return { openKey: (keyId) => ring.openKey(keyId), sealKey: () => Promise.reject(new AppError('INTERNAL', { reason: 'record_ring_opens_only' })) };
}

interface Loaded {
  readonly record: RecordRow;
  readonly rel: Relations;
  readonly def: CheckinDefinition;
  readonly access: ReadAccess | null;
  readonly replayed: boolean;
  /** Present when asked for: what a write that seals needs. */
  readonly ring: KeyRing | null;
  readonly carried: readonly string[];
}

/** The record's facts in one read batch (08 §8.3); NOT_FOUND when it doesn't exist. */
async function load(ctx: CheckinContext, recordId: string, opts: { idem?: Idempotency; seal?: boolean; carried?: boolean } = {}): Promise<Loaded> {
  const { db } = ctx;
  const stmts: Stmt[] = [recordRead(db, recordId), relationsRead(db, { record: recordId }, ctx.actor.personId, today(ctx))];
  const at = { settings: -1, replay: -1, carried: -1 };
  if (opts.seal) at.settings = stmts.push(approvedCompanySettingsRead(db)) - 1;
  if (opts.idem) at.replay = stmts.push(replayRead(db, opts.idem)) - 1;
  if (opts.carried) at.carried = stmts.push(carriedRead(db, recordId)) - 1;
  const res = await readBatch(db, stmts, ctx.budget);
  const record = recordOf(res[0]);
  if (record === null || record.kind !== 'checkin') throw notFound('record_unknown');
  const rel = relationsOf(res[1]);
  const def = checkinDefinition(record.definition, record.componentKey);
  const ring = opts.seal
    ? requestKeyRing(db, ctx.budget, ctx.keys, await yearStartMonth(settingsRows(res[at.settings]), record.companySettingsVersionId, today(ctx)), ctx.now)
    : null;
  return {
    record,
    rel,
    def,
    access: readAccess(ctx.actor.personId, factsOf(record), rel, def.audiences),
    replayed: at.replay >= 0 && replayOf(res[at.replay]),
    ring,
    carried: at.carried >= 0 ? idsOf(res[at.carried]) : [],
  };
}

function may(action: WriteAction, ctx: CheckinContext, l: Loaded): void {
  assertMayWrite(action, ctx.actor.personId, factsOf(l.record), l.access !== null);
}

/** The audit event of a check-in action; a delegate's names the delegator and the delegation (AZ-68). */
function event(ctx: CheckinContext, action: AuditAction, r: Pick<RecordRow, 'id' | 'subjectPersonId' | 'programmeId' | 'cycleId'>, x: { basis: Basis; delegation?: { id: string; delegatorPersonId: string } | null; reasonCode?: string }): AuditEvent {
  const actor = x.delegation
    ? { type: 'person' as const, ref: ctx.actor.personRef, onBehalfOfPersonId: x.delegation.delegatorPersonId }
    : { type: 'person' as const, ref: ctx.actor.personRef };
  return {
    at: ctx.now,
    actor,
    context: ctx.audit,
    action,
    resource: { type: 'record', ids: [r.id] },
    subjectPersonId: r.subjectPersonId,
    programmeId: r.programmeId,
    ...(r.cycleId === null ? {} : { cycleId: r.cycleId }),
    basis: x.basis,
    ...(x.delegation ? { grantId: x.delegation.id } : {}),
    ...(x.reasonCode === undefined ? {} : { reasonCode: x.reasonCode }),
  };
}

/** The author's delegation, when a delegate wrote the record (AZ-68): it rides on their version and audit. */
function authorDelegation(r: RecordRow, me: string): { id: string; delegatorPersonId: string } | null {
  return r.delegationId !== null && r.delegation !== null && r.authorPersonId === me ? { id: r.delegationId, delegatorPersonId: r.delegation.delegatorPersonId } : null;
}

// --- Reading ------------------------------------------------------------------------------------------------------

async function openItems(ring: KeyRing, items: readonly ItemWithText[]): Promise<Map<string, ActionItem>> {
  const opened = await Promise.all(items.map(async (i) => actionItemView(i, await openItemText(ring, i.id, i.textCt))));
  return new Map(opened.map((i) => [i.id, i]));
}

/** The items a version lists, in its order; any that closed elsewhere since are read by id. */
async function listedItems(ctx: CheckinContext, ring: KeyRing, ids: readonly string[], have: ReadonlyMap<string, ActionItem>): Promise<ActionItem[]> {
  const missing = ids.filter((id) => !have.has(id));
  const more = missing.length === 0 ? new Map<string, ActionItem>() : await openItems(ring, itemsOf((await readBatch(ctx.db, [itemsByIdRead(ctx.db, missing)], ctx.budget))[0]));
  return ids.map((id) => {
    const item = have.get(id) ?? more.get(id);
    if (item === undefined) throw new AppError('INTERNAL', { reason: 'record_item_missing' });
    return item;
  });
}

/** The `.view` event of a content read, de-duplicated per participant and day (D71); a delegate's per request. */
function viewAudit(ctx: CheckinContext, l: Loaded): Stmt {
  const access = l.access;
  if (access === null || access.view !== 'full') throw new AppError('INTERNAL', { reason: 'record_view_audit' });
  const delegation = access.delegationId !== undefined && l.rel.delegation ? l.rel.delegation : null;
  const e = event(ctx, 'checkin.view', l.record, { basis: access.basis, delegation });
  return auditInsert(ctx.db, e, { kind: 'read', mode: delegation ? 'per_request' : 'participant_day' });
}

/**
 * The record through the reader's view (LL-28). A full view's reads run with its `checkin.view` event when `audit`
 * (API-014); the answer to a write runs without, since the write's own event covers the content it returns.
 */
async function render(ctx: CheckinContext, l: Loaded, audit: boolean): Promise<RecordView> {
  const { db } = ctx;
  const r = l.record;
  if (l.access === null) throw notFound('record_unreadable');
  const full = l.access.view === 'full';
  const authorDraft = full && l.access.basis === 'author' && r.state === 'draft';
  const named = [r.subjectPersonId, r.authorPersonId, ...(r.delegation ? [r.delegation.delegatorPersonId] : [])];
  const stmts = [versionsRead(db, r.id, full && r.currentSeq > 0 ? r.currentSeq : null), ackRead(db, r.id, full), peopleRead(db, r.id, named)];
  if (full) stmts.push(itemsRead(db, r.id, r.subjectPersonId), audienceRead(db, r.subjectPersonId, r.recordOn, today(ctx)));
  if (authorDraft) stmts.push(draftRead(db, r.id));
  let res: readonly D1Result[];
  if (full && audit) {
    const out = await runBatch(db, { changes: [], audit: [viewAudit(ctx, l)], outbox: [], reads: stmts }, { budget: ctx.budget });
    if (out.replayed) throw new AppError('INTERNAL', { reason: 'record_view_replayed' });
    res = out.reads;
  } else res = await readBatch(db, stmts, ctx.budget);

  const versions = versionsOf(res[0]);
  const ack = ackOf(res[1]);
  const names = peopleOf(res[2]);
  if (!full) return metadataView(r, l.def, names, ack);

  const ring = l.ring ?? openingRing(ctx);
  const items = await openItems(ring, itemsOf(res[3]));
  const currentRow = versions.find((v) => v.seq === r.currentSeq);
  let current = null;
  if (currentRow?.contentCt) {
    const content = await openVersion(ring, l.def.form, r.id, r.currentSeq, currentRow.contentCt);
    current = { seq: r.currentSeq, answers: content.answers, actionItems: await listedItems(ctx, ring, content.itemIds, items) };
  }
  const draftCt = authorDraft ? draftOf(res[5]) : null;
  const draft = draftCt === null || r.draftSavedAt === null ? null : { ...(await openDraft(ring, l.def.form, r.id, r.version, draftCt)), savedAt: r.draftSavedAt };
  const carried = authorDraft ? [...items.values()].filter((i) => i.state === 'open' && i.originRecordId !== r.id) : [];
  const ackNote = ack?.commentCt ? await openAckNote(ring, ack.id, ack.commentCt) : null;
  return fullView(r, l.def, names, ack, { current, draft, carried, ackNote, versions, audience: audienceOf(res[4]) });
}

/** API-014. */
export async function readRecord(ctx: CheckinContext, recordId: string): Promise<RecordView> {
  return render(ctx, await load(ctx, recordId), true);
}

/** The record after a write, or for a replay: fresh facts, then the writer's view. */
async function after(ctx: CheckinContext, recordId: string): Promise<RecordView> {
  return render(ctx, await load(ctx, recordId), false);
}

/** API-020: one version, content and all, for a reader of the record's content. */
export async function readVersion(ctx: CheckinContext, recordId: string, seq: number): Promise<RecordVersion> {
  const { db } = ctx;
  const l = await load(ctx, recordId);
  if (l.access === null) throw notFound('record_unreadable');
  if (l.access.view !== 'full') throw new AppError('FORBIDDEN', { reason: 'policy:record.read_content' });
  const r = l.record;
  const stmts = [versionsRead(db, r.id, seq), itemsRead(db, r.id, r.subjectPersonId), peopleRead(db, r.id, [])];
  const out = await runBatch(db, { changes: [], audit: [viewAudit(ctx, l)], outbox: [], reads: stmts }, { budget: ctx.budget });
  if (out.replayed) throw new AppError('INTERNAL', { reason: 'record_view_replayed' });
  const row = versionsOf(out.reads[0]).find((v) => v.seq === seq);
  if (row?.contentCt == null) throw notFound('record_version_unknown');
  const ring = openingRing(ctx);
  const content = await openVersion(ring, l.def.form, r.id, seq, row.contentCt);
  const items = await listedItems(ctx, ring, content.itemIds, await openItems(ring, itemsOf(out.reads[1])));
  return { ...versionSummary(row, peopleOf(out.reads[2])), recordId: r.id, recordOn: row.recordOn, answers: [...content.answers], actionItems: items };
}

// --- B-03 start (API-012) -----------------------------------------------------------------------------------------

/** The record a committed start made: the assignment holds it until a discard frees it. */
async function startReplay(ctx: CheckinContext, a: AssignmentRow): Promise<Written<RecordView>> {
  const fresh = assignmentOf((await readBatch(ctx.db, [assignmentRead(ctx.db, a.id)], ctx.budget))[0]);
  if (fresh?.recordId == null) throw guardError('not_startable');
  return { value: await after(ctx, fresh.recordId), replayed: true };
}

export async function startCheckin(ctx: CheckinContext, assignmentId: string, idempotencyKey: string): Promise<Written<RecordView>> {
  const { db, now } = ctx;
  const me = ctx.actor.personId;
  const idem = idemOf(ctx, idempotencyKey);
  const res = await readBatch(db, [assignmentRead(db, assignmentId), relationsRead(db, { assignment: assignmentId }, me, today(ctx)), replayRead(db, idem)], ctx.budget);
  const a = assignmentOf(res[0]);
  if (a === null) throw notFound('assignment_unknown');
  const rel = relationsOf(res[1]);
  if (replayOf(res[2])) return startReplay(ctx, a);
  const start = startBasis(me, a.accountablePersonId, rel);
  if (start === null) throw refusal(knowsSubject(rel, a.programmeId), 'policy:assignment.start');
  if (a.kind !== 'checkin' || a.state !== 'pending') throw guardError('not_startable');
  if (!windowOpen(now, a.windowOpenAt, a.closeAt)) throw new AppError('WINDOW_CLOSED', { reason: 'start_window' });
  checkinDefinition(a.definition, a.componentKey); // a check-in component with its form, or a data fault

  const recordId = uuid();
  const delegation = start.delegation;
  const record = { id: recordId, subjectPersonId: a.subjectPersonId, programmeId: a.programmeId, cycleId: a.cycleId };
  const plan: BatchPlan = {
    guard: startGuard(db, { assignmentId: a.id, me, delegationId: delegation?.id ?? null, now, today: today(ctx) }),
    changes: [
      recordInsert(
        db,
        {
          ...record,
          programmeVersionId: a.definition.programmeVersionId,
          assignmentId: a.id,
          componentKey: a.componentKey,
          authorPersonId: me,
          accountablePersonId: a.accountablePersonId,
          delegationId: delegation?.id ?? null,
          recordOn: today(ctx),
        },
        now,
      ),
      assignmentStarted(db, a.id, recordId, a.version, now),
      assignmentEvent(db, { assignmentId: a.id, event: 'started', actorPersonId: me, onBehalfOfPersonId: delegation?.delegatorPersonId ?? null, at: now }),
    ],
    audit: [auditInsert(db, event(ctx, 'checkin.start', record, { basis: start.basis, delegation }), { kind: 'idem', idem })],
    outbox: [],
  };
  const out = await runBatch(db, plan, { budget: ctx.budget, idem });
  if (out.replayed) return startReplay(ctx, a);
  return { value: await after(ctx, recordId), replayed: false };
}

// --- B-05 autosave (API-015) and B-06 discard (API-016) -------------------------------------------------------------

function windowStart(r: RecordRow): IsoDate | null {
  return r.assignment === null ? null : istDate(r.assignment.windowOpenAt);
}

/** API-015: the draft, re-sealed under the row's next version. Not audited, so no Idempotency-Key (§7.1). */
export async function saveDraft(ctx: CheckinContext, recordId: string, ifMatch: number, body: DraftBody): Promise<{ version: number; savedAt: IsoInstant }> {
  const l = await load(ctx, recordId, { seal: true });
  const r = l.record;
  may('record.edit', ctx, l);
  if (r.version !== ifMatch) throw stale(r);
  if (r.state !== 'draft') throw guardError('not_editable');
  const form = l.def.form;
  const issues: Issue[] = [
    ...checkAnswers(form, body.answers, 'draft'),
    ...recordOnIssues(form, body.recordOn as IsoDate, body.answers, windowStart(r), today(ctx), false),
    ...planItems(body.actionItems, [], actionItemsQuestion(form), false).issues,
  ];
  if (issues.length > 0) throw validationFailed(issues, 'draft_invalid');
  const next = r.version + 1;
  const ct = await sealDraft(l.ring as KeyRing, form, r.id, next, body.recordOn as IsoDate, { answers: body.answers, actionItems: body.actionItems });
  await runBatch(
    ctx.db,
    {
      guard: draftGuard(ctx.db, 'not_editable', r.id, ctx.actor.personId),
      versionBump: { stmt: draftSave(ctx.db, r.id, r.version, ct, body.recordOn as IsoDate, ctx.now), table: 'record', id: r.id, expected: r.version },
      changes: [],
      audit: [],
      outbox: [],
    },
    { budget: ctx.budget },
  );
  return { version: next, savedAt: ctx.now };
}

/** API-016: the draft goes, and the assignment is pending again. */
export async function discardDraft(ctx: CheckinContext, recordId: string, idempotencyKey: string): Promise<{ replayed: boolean }> {
  const { db, now } = ctx;
  const idem = idemOf(ctx, idempotencyKey);
  const l = await load(ctx, recordId, { idem });
  if (l.replayed) return { replayed: true };
  const r = l.record;
  may('record.edit', ctx, l);
  if (r.state !== 'draft') throw guardError('not_discardable');
  const delegation = authorDelegation(r, ctx.actor.personId);
  const changes =
    r.assignmentId === null
      ? []
      : [
          assignmentReleased(db, r.assignmentId, now),
          assignmentEvent(db, { assignmentId: r.assignmentId, event: 'discarded', actorPersonId: ctx.actor.personId, onBehalfOfPersonId: delegation?.delegatorPersonId ?? null, at: now }),
        ];
  const out = await runBatch(
    db,
    {
      guard: draftGuard(db, 'not_discardable', r.id, ctx.actor.personId),
      versionBump: { stmt: draftDiscard(db, r.id, r.version, now), table: 'record', id: r.id, expected: r.version },
      changes,
      audit: [auditInsert(db, event(ctx, 'checkin.discard', r, { basis: delegation ? 'delegate' : 'author', delegation }), { kind: 'idem', idem })],
      outbox: [],
    },
    { budget: ctx.budget, idem },
  );
  return { replayed: out.replayed };
}

// --- B-04 submit (API-017) ------------------------------------------------------------------------------------------

/** The acknowledgement a shared version opens (D83, D87, D88; CFG-102). */
function shared(l: Loaded, recordOn: IsoDate, concern: boolean, on: IsoDate): Shared {
  const ack = l.def.component.acknowledge;
  if (!ack.required) return { recordOn, concern, ackState: 'none', ackDueOn: null };
  return { recordOn, concern, ackState: 'awaiting', ackDueOn: ackDueOn(on, ackDueDays(l.record.ackDueDaysJson, ack)) };
}

const concernOf = (answers: DraftBody['answers']): boolean => answers.some((a) => a.type === 'concern_flag' && a.value);

export async function submitRecord(ctx: CheckinContext, recordId: string, ifMatch: number, body: DraftBody, idempotencyKey: string): Promise<Written<RecordView>> {
  const { db, now } = ctx;
  const me = ctx.actor.personId;
  const idem = idemOf(ctx, idempotencyKey);
  const l = await load(ctx, recordId, { idem, seal: true, carried: true });
  if (l.replayed) return { value: await after(ctx, recordId), replayed: true };
  const r = l.record;
  may('record.submit', ctx, l);
  if (r.version !== ifMatch) throw stale(r);
  if (r.state !== 'draft') throw guardError('not_submittable');
  if (r.assignment !== null && r.currentSeq === 0 && now > r.assignment.closeAt) throw new AppError('WINDOW_CLOSED', { reason: 'submit_window' });
  if (r.delegationId !== null && r.delegation?.state !== 'active') throw guardError('not_submittable');

  const form = l.def.form;
  const recordOn = body.recordOn as IsoDate;
  const items = planItems(
    body.actionItems,
    l.carried.map((id) => ({ id })),
    actionItemsQuestion(form),
    true,
  );
  const issues: Issue[] = [...checkAnswers(form, body.answers, 'final'), ...recordOnIssues(form, recordOn, body.answers, windowStart(r), today(ctx), true), ...items.issues];
  if (issues.length > 0) throw validationFailed(issues, 'submit_invalid');

  const ring = l.ring as KeyRing;
  const added: ItemToInsert[] = await Promise.all(items.plan.added.map(async (i) => {
    const id = uuid();
    return { ...i, id, textCt: await sealItemText(ring, id, i.text, recordOn) };
  }));
  const listed = [...l.carried, ...added.map((i) => i.id)];
  const contentCt = await sealVersion(ring, form, r.id, 1, recordOn, { answers: body.answers, itemIds: listed, amendNote: null });
  const concern = concernOf(body.answers);
  const s = shared(l, recordOn, concern, today(ctx));
  const delegation = authorDelegation(r, me);
  const scope = { recordId: r.id, subjectPersonId: r.subjectPersonId, now };
  const closed = [...items.plan.done, ...items.plan.dropped];
  const plan: BatchPlan = {
    guard: submitGuard(db, r.id, me, now),
    versionBump: { stmt: recordSubmit(db, r.id, r.version, s, now), table: 'record', id: r.id, expected: r.version },
    changes: [
      versionInsert(
        db,
        {
          recordId: r.id,
          seq: 1,
          subjectPersonId: r.subjectPersonId,
          recordOn,
          contentCt,
          concern,
          submittedBy: me,
          onBehalfOf: delegation?.delegatorPersonId ?? null,
          delegationId: delegation?.id ?? null,
          amendReasonCode: null,
        },
        items.plan.keptOpen.length + added.length,
        now,
      ),
      ...(r.assignmentId === null
        ? []
        : [
            assignmentSubmitted(db, r.assignmentId, now),
            assignmentEvent(db, { assignmentId: r.assignmentId, event: 'submitted', actorPersonId: me, onBehalfOfPersonId: delegation?.delegatorPersonId ?? null, at: now }),
          ]),
      ...itemInserts(db, { ...scope, seq: 1, createdOn: recordOn }, added),
      ...itemsClose(db, 'done', scope, items.plan.done),
      ...itemsClose(db, 'dropped', scope, items.plan.dropped),
      itemsCarry(db, scope, closed),
    ],
    audit: [auditInsert(db, event(ctx, 'checkin.submit', r, { basis: delegation ? 'delegate' : 'author', delegation }), { kind: 'idem', idem })],
    outbox: [sharedNotification(db, { recordId: r.id, seq: 1, subjectPersonId: r.subjectPersonId, ackDueOn: s.ackDueOn, now })],
  };
  const out = await runBatch(db, plan, { budget: ctx.budget, idem });
  return { value: await after(ctx, recordId), replayed: out.replayed };
}

// --- B-08 amend (API-018) -------------------------------------------------------------------------------------------

export async function amendRecord(ctx: CheckinContext, recordId: string, body: AmendBody, idempotencyKey: string): Promise<Written<RecordView>> {
  const { db, now } = ctx;
  const me = ctx.actor.personId;
  const idem = idemOf(ctx, idempotencyKey);
  const l = await load(ctx, recordId, { idem, seal: true });
  if (l.replayed) return { value: await after(ctx, recordId), replayed: true };
  const r = l.record;
  may('record.amend', ctx, l);
  if (r.state !== 'submitted') throw guardError('not_amendable');
  const reason = amendReasonError(body);
  if (reason !== null) throw reason;

  const form = l.def.form;
  const recordOn = body.recordOn as IsoDate;
  const ring = l.ring as KeyRing;
  // The current version's item list carries over: an amend changes the answers, not the items (B-08).
  const prev = versionsOf((await readBatch(db, [versionsRead(db, r.id, r.currentSeq)], ctx.budget))[0]).find((v) => v.seq === r.currentSeq);
  if (prev?.contentCt == null) throw new AppError('INTERNAL', { reason: 'record_version_missing' });
  const listed = (await openVersion(ring, form, r.id, r.currentSeq, prev.contentCt)).itemIds;
  const issues: Issue[] = [
    ...checkAnswers(form, body.answers, 'final'),
    ...recordOnIssues(form, recordOn, body.answers, windowStart(r), today(ctx), true),
    ...amendItemIssues(body.actionItems, listed),
  ];
  if (issues.length > 0) throw validationFailed(issues, 'amend_invalid');

  const seq = r.currentSeq + 1;
  const note = body.reasonNote?.trim() ? body.reasonNote.trim() : null;
  const contentCt = await sealVersion(ring, form, r.id, seq, recordOn, { answers: body.answers, itemIds: listed, amendNote: note });
  const concern = concernOf(body.answers);
  const s = shared(l, recordOn, concern, today(ctx));
  const delegation = authorDelegation(r, me);
  const plan: BatchPlan = {
    guard: amendGuard(db, r.id, me),
    versionBump: { stmt: recordAmend(db, r.id, r.version, seq, s, now), table: 'record', id: r.id, expected: r.version },
    changes: [
      versionInsert(
        db,
        {
          recordId: r.id,
          seq,
          subjectPersonId: r.subjectPersonId,
          recordOn,
          contentCt,
          concern,
          submittedBy: me,
          onBehalfOf: delegation?.delegatorPersonId ?? null,
          delegationId: delegation?.id ?? null,
          amendReasonCode: body.reasonCode,
        },
        { listed },
        now,
      ),
    ],
    audit: [
      auditInsert(
        db,
        event(ctx, 'checkin.amend', r, { basis: delegation ? 'delegate' : r.authorPersonId === me ? 'author' : 'primary_manager', delegation, reasonCode: body.reasonCode }),
        { kind: 'idem', idem },
      ),
    ],
    outbox: [sharedNotification(db, { recordId: r.id, seq, subjectPersonId: r.subjectPersonId, ackDueOn: s.ackDueOn, now })],
  };
  const out = await runBatch(db, plan, { budget: ctx.budget, idem });
  return { value: await after(ctx, recordId), replayed: out.replayed };
}

// --- B-07 acknowledge (API-019) -------------------------------------------------------------------------------------

export async function acknowledgeRecord(ctx: CheckinContext, recordId: string, body: ReturnType<typeof AcknowledgeBody.parse>, idempotencyKey: string): Promise<Written<RecordView>> {
  const { db, now } = ctx;
  const me = ctx.actor.personId;
  const idem = idemOf(ctx, idempotencyKey);
  const l = await load(ctx, recordId, { idem, seal: true });
  if (l.replayed) return { value: await after(ctx, recordId), replayed: true };
  const r = l.record;
  may('record.acknowledge', ctx, l);
  if (r.state !== 'submitted' || r.ackState !== 'awaiting') throw guardError('not_acknowledgeable');
  const note = body.note ?? null;
  if (note !== null && note.length > l.def.component.acknowledge.commentMaxChars) {
    throw validationFailed([{ field: 'note', code: 'too_long' }], 'ack_note');
  }
  const ackId = uuid();
  const commentCt = note === null ? null : await sealAckNote(l.ring as KeyRing, ackId, note, today(ctx));
  const plan: BatchPlan = {
    guard: acknowledgeGuard(db, r.id, me),
    versionBump: { stmt: recordAcknowledged(db, r.id, r.version, now), table: 'record', id: r.id, expected: r.version },
    changes: [acknowledgementInsert(db, { id: ackId, recordId: r.id, commentCt, now, today: today(ctx) })],
    audit: [auditInsert(db, event(ctx, 'checkin.acknowledge', r, { basis: 'self' }), { kind: 'idem', idem })],
    outbox: [],
  };
  const out = await runBatch(db, plan, { budget: ctx.budget, idem });
  return { value: await after(ctx, recordId), replayed: out.replayed };
}

// --- API-010: the subject marks their own item done --------------------------------------------------------------------

export interface ItemDoneOptions {
  /** The audit action to write: `ITEM_STATUS_ACTION` once the allow-list has it. A test may name a stand-in. */
  readonly auditAction?: AuditAction;
}

async function itemAnswer(ctx: CheckinContext, row: ItemWithText | undefined): Promise<ActionItem> {
  if (row === undefined) throw notFound('item_unknown');
  return actionItemView(row, await openItemText(openingRing(ctx), row.id, row.textCt));
}

export async function markItemDone(ctx: CheckinContext, itemId: string, idempotencyKey: string, opts: ItemDoneOptions = {}): Promise<Written<ActionItem>> {
  const { db, now } = ctx;
  const me = ctx.actor.personId;
  const idem = idemOf(ctx, idempotencyKey);
  const res = await readBatch(db, [itemRead(db, itemId), replayRead(db, idem)], ctx.budget);
  const item = itemOf(res[0]);
  // /me/: another person's item is not there for this principal at all (AZ-38).
  if (item === null || item.subjectPersonId !== me) throw notFound('item_unknown');
  if (replayOf(res[1])) return { value: await itemAnswer(ctx, itemsOf((await readBatch(db, [itemsByIdRead(db, [itemId])], ctx.budget))[0])[0]), replayed: true };
  if (item.owner !== 'self') throw new AppError('FORBIDDEN', { reason: 'policy:action_item.own_status' });
  if (item.state !== 'open') throw guardError('not_own_open_item');
  const action = opts.auditAction ?? (isAuditAction(ITEM_STATUS_ACTION) ? ITEM_STATUS_ACTION : null);
  if (action === null) throw new AppError('INTERNAL', { reason: 'audit_action_missing' });
  const e: AuditEvent = {
    at: now,
    actor: { type: 'person', ref: ctx.actor.personRef },
    context: ctx.audit,
    action,
    resource: { type: 'action_item', ids: [item.id] },
    subjectPersonId: me,
    programmeId: item.programmeId,
    basis: 'self',
  };
  const out = await runBatch(
    db,
    {
      guard: ownItemGuard(db, item.id, me),
      versionBump: { stmt: itemDone(db, item.id, item.version, now), table: 'action_item', id: item.id, expected: item.version },
      changes: [],
      audit: [auditInsert(db, e, { kind: 'idem', idem })],
      outbox: [],
      reads: [itemsByIdRead(db, [item.id])],
    },
    { budget: ctx.budget, idem },
  );
  const rows = out.replayed ? (await readBatch(db, [itemsByIdRead(db, [item.id])], ctx.budget))[0] : out.reads[0];
  return { value: await itemAnswer(ctx, itemsOf(rows)[0]), replayed: out.replayed };
}

export type { RecordView };
export type CheckinRecord = Extract<RecordView, { view: 'full' }>;
