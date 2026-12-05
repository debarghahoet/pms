// What every check-in request reads before it decides (08 §6.2, §8.3): the record or assignment with its window,
// cycle and pinned definition parts; the principal's relationships to the subject and role grants, today; and, for
// an audited write, whether its Idempotency-Key already committed. One read batch, one query (LL-13). No content
// column is read here: content is read only in the batch that audits it (LL-27).
import { idemDedupeKey, type Idempotency, prepare, type Stmt } from '@pms/platform/db';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import type { ActiveRole, Relations } from '../engine/authorize.ts';
import type { DefinitionParts } from '../engine/definition.ts';

/** The pinned programme version's parts a check-in needs, as JSON text (parsed in engine/definition.ts). */
const DEFINITION_PARTS = `json_extract(pv.definition_json, '$.title') AS programme_title,
       json_extract(pv.definition_json, '$.components') AS components_json,
       json_extract(pv.definition_json, '$.forms') AS forms_json,
       json_extract(pv.definition_json, '$.visibility.checkinContent') AS audiences_json`;

export type RecordState = 'draft' | 'submitted' | 'discarded';
export type AckState = 'none' | 'awaiting' | 'acknowledged';

export interface RecordRow {
  readonly id: string;
  readonly kind: string;
  readonly programmeId: string;
  readonly cycleId: string | null;
  readonly assignmentId: string | null;
  readonly componentKey: string;
  readonly subjectPersonId: string;
  readonly authorPersonId: string;
  readonly accountablePersonId: string;
  readonly delegationId: string | null;
  readonly recordOn: IsoDate;
  readonly state: RecordState;
  readonly currentSeq: number;
  readonly draftSavedAt: IsoInstant | null;
  readonly concernFlag: boolean | null;
  readonly ackState: AckState;
  readonly ackDueOn: IsoDate | null;
  readonly firstSubmittedAt: IsoInstant | null;
  readonly version: number;
  /** The assignment's state and close, and its window's opening (B-04's guard; SCR-04's date). */
  readonly assignment: { readonly state: string; readonly closeAt: IsoInstant; readonly windowOpenAt: IsoInstant } | null;
  readonly companySettingsVersionId: string | null;
  /** The cycle's `ack_due_days` setting (CFG-102): the latest set before the cycle opened (BR-10). */
  readonly ackDueDaysJson: string | null;
  readonly delegation: { readonly state: string; readonly delegatorPersonId: string } | null;
  readonly definition: DefinitionParts;
}

interface RawRecord {
  id: string;
  kind: string;
  programme_id: string;
  programme_version_id: string;
  cycle_id: string | null;
  assignment_id: string | null;
  component_key: string;
  subject_person_id: string;
  author_person_id: string;
  accountable_person_id: string;
  delegation_id: string | null;
  record_on: string;
  state: RecordState;
  current_seq: number;
  draft_saved_at: string | null;
  concern_flag: number | null;
  ack_state: AckState;
  ack_due_on: string | null;
  first_submitted_at: string | null;
  version: number;
  assignment_state: string | null;
  assignment_close_at: string | null;
  window_open_at: string | null;
  company_settings_version_id: string | null;
  ack_due_days_json: string | null;
  delegation_state: string | null;
  delegator_person_id: string | null;
  programme_title: string;
  components_json: string | null;
  forms_json: string | null;
  audiences_json: string | null;
}

export function recordRead(db: D1Database, recordId: string): Stmt {
  return prepare(
    db,
    `SELECT r.id, r.kind, r.programme_id, r.programme_version_id, r.cycle_id, r.assignment_id, r.component_key,
       r.subject_person_id, r.author_person_id, r.accountable_person_id, r.delegation_id, r.record_on, r.state,
       r.current_seq, r.draft_saved_at, r.concern_flag, r.ack_state, r.ack_due_on, r.first_submitted_at, r.version,
       a.state AS assignment_state, a.close_at AS assignment_close_at, w.open_at AS window_open_at,
       c.company_settings_version_id,
       (SELECT s.value_json FROM programme_setting s
         WHERE s.programme_id = r.programme_id AND s.key = 'ack_due_days' AND s.created_at <= c.opened_at
         ORDER BY s.seq DESC LIMIT 1) AS ack_due_days_json,
       d.state AS delegation_state, d.delegator_person_id,
       ${DEFINITION_PARTS}
     FROM record r
     JOIN programme_version pv ON pv.id = r.programme_version_id
     LEFT JOIN assignment a ON a.id = r.assignment_id
     LEFT JOIN cycle_window w ON w.id = a.window_id
     LEFT JOIN cycle c ON c.id = r.cycle_id
     LEFT JOIN delegation d ON d.id = r.delegation_id
     WHERE r.id = :r`,
    { r: recordId },
  );
}

export function recordOf(result: D1Result | undefined): RecordRow | null {
  const x = result?.results[0] as RawRecord | undefined;
  if (x === undefined) return null;
  return {
    id: x.id,
    kind: x.kind,
    programmeId: x.programme_id,
    cycleId: x.cycle_id,
    assignmentId: x.assignment_id,
    componentKey: x.component_key,
    subjectPersonId: x.subject_person_id,
    authorPersonId: x.author_person_id,
    accountablePersonId: x.accountable_person_id,
    delegationId: x.delegation_id,
    recordOn: x.record_on as IsoDate,
    state: x.state,
    currentSeq: x.current_seq,
    draftSavedAt: x.draft_saved_at as IsoInstant | null,
    concernFlag: x.concern_flag === null ? null : x.concern_flag === 1,
    ackState: x.ack_state,
    ackDueOn: x.ack_due_on as IsoDate | null,
    firstSubmittedAt: x.first_submitted_at as IsoInstant | null,
    version: x.version,
    assignment:
      x.assignment_state === null || x.assignment_close_at === null || x.window_open_at === null
        ? null
        : { state: x.assignment_state, closeAt: x.assignment_close_at as IsoInstant, windowOpenAt: x.window_open_at as IsoInstant },
    companySettingsVersionId: x.company_settings_version_id,
    ackDueDaysJson: x.ack_due_days_json,
    delegation: x.delegation_state === null || x.delegator_person_id === null ? null : { state: x.delegation_state, delegatorPersonId: x.delegator_person_id },
    definition: {
      programmeVersionId: x.programme_version_id,
      programmeTitle: x.programme_title,
      componentsJson: x.components_json,
      formsJson: x.forms_json,
      audiencesJson: x.audiences_json,
    },
  };
}

export interface AssignmentRow {
  readonly id: string;
  readonly kind: string;
  readonly state: string;
  readonly cycleId: string;
  readonly programmeId: string;
  readonly componentKey: string;
  readonly subjectPersonId: string;
  readonly accountablePersonId: string;
  readonly closeAt: IsoInstant;
  readonly windowOpenAt: IsoInstant;
  readonly version: number;
  readonly recordId: string | null;
  readonly companySettingsVersionId: string;
  readonly definition: DefinitionParts;
}

export function assignmentRead(db: D1Database, assignmentId: string): Stmt {
  return prepare(
    db,
    `SELECT a.id, a.kind, a.state, a.cycle_id, a.programme_id, a.component_key, a.subject_person_id,
       a.accountable_person_id, a.close_at, a.version, a.record_id, w.open_at AS window_open_at,
       c.programme_version_id, c.company_settings_version_id,
       ${DEFINITION_PARTS}
     FROM assignment a
     JOIN cycle_window w ON w.id = a.window_id
     JOIN cycle c ON c.id = a.cycle_id
     JOIN programme_version pv ON pv.id = c.programme_version_id
     WHERE a.id = :a`,
    { a: assignmentId },
  );
}

export function assignmentOf(result: D1Result | undefined): AssignmentRow | null {
  const x = result?.results[0] as Record<string, string | number | null> | undefined;
  if (x === undefined) return null;
  const s = (k: string) => x[k] as string;
  return {
    id: s('id'),
    kind: s('kind'),
    state: s('state'),
    cycleId: s('cycle_id'),
    programmeId: s('programme_id'),
    componentKey: s('component_key'),
    subjectPersonId: s('subject_person_id'),
    accountablePersonId: s('accountable_person_id'),
    closeAt: s('close_at') as IsoInstant,
    windowOpenAt: s('window_open_at') as IsoInstant,
    version: x.version as number,
    recordId: x.record_id as string | null,
    companySettingsVersionId: s('company_settings_version_id'),
    definition: {
      programmeVersionId: s('programme_version_id'),
      programmeTitle: s('programme_title'),
      componentsJson: x.components_json as string | null,
      formsJson: x.forms_json as string | null,
      audiencesJson: x.audiences_json as string | null,
    },
  };
}

/** Where a request's subject comes from: the record, assignment or action item it names. */
export type SubjectOf = { readonly record: string } | { readonly assignment: string } | { readonly item: string };

function subjectSql(of: SubjectOf): { sql: string; id: string } {
  if ('record' in of) return { sql: 'SELECT subject_person_id FROM record WHERE id = :id', id: of.record };
  if ('assignment' in of) return { sql: 'SELECT subject_person_id FROM assignment WHERE id = :id', id: of.assignment };
  return { sql: 'SELECT subject_person_id FROM action_item WHERE id = :id', id: of.item };
}

/**
 * The principal's relationships to the subject today (06 §3; AZ-33): the primary graph's depth 1 and 2 (org_ancestor
 * holds today's), the head of the subject's department, an active delegation to them, and their role grants.
 */
export function relationsRead(db: D1Database, of: SubjectOf, me: string, today: IsoDate): Stmt {
  const subject = subjectSql(of);
  return prepare(
    db,
    `SELECT s.id = :me AS self,
       EXISTS (SELECT 1 FROM org_ancestor WHERE ancestor_id = :me AND descendant_id = s.id AND depth = 1) AS primary_manager,
       EXISTS (SELECT 1 FROM org_ancestor WHERE ancestor_id = :me AND descendant_id = s.id AND depth = 2) AS skip_level,
       EXISTS (SELECT 1 FROM org_unit_head h WHERE h.org_unit_id = s.department_id AND h.head_person_id = :me
                AND h.valid_from <= :today AND (h.valid_to IS NULL OR h.valid_to >= :today)) AS department_head,
       (SELECT json_object('id', d.id, 'delegatorPersonId', d.delegator_person_id, 'coversFrom', d.covers_from)
          FROM delegation d WHERE d.subject_person_id = s.id AND d.delegate_person_id = :me AND d.state = 'active'
           AND d.valid_from <= :today AND d.valid_to >= :today ORDER BY d.valid_from DESC LIMIT 1) AS delegation_json,
       (SELECT joined_on FROM employment_period WHERE person_id = s.id AND exited_on IS NULL
         ORDER BY joined_on DESC LIMIT 1) AS subject_joined_on,
       s.department_id AS subject_department_id,
       (SELECT json_group_array(json_object('role', g.role, 'scopeKind', g.scope_kind, 'scope', json(g.scope_json)))
          FROM role_grant g WHERE g.person_id = :me AND g.state = 'active' AND g.valid_from <= :today
           AND (g.valid_to IS NULL OR g.valid_to >= :today)) AS roles_json
     FROM person s WHERE s.id = (${subject.sql})`,
    { me, today, id: subject.id },
  );
}

const NO_RELATIONS: Relations = {
  self: false,
  primaryManager: false,
  skipLevel: false,
  departmentHead: false,
  delegation: null,
  subjectJoinedOn: null,
  subjectDepartmentId: null,
  roles: [],
};

export function relationsOf(result: D1Result | undefined): Relations {
  const x = result?.results[0] as Record<string, string | number | null> | undefined;
  if (x === undefined) return NO_RELATIONS;
  const delegation = x.delegation_json === null ? null : (JSON.parse(x.delegation_json as string) as Relations['delegation']);
  const roles = JSON.parse((x.roles_json as string | null) ?? '[]') as ActiveRole[];
  return {
    self: x.self === 1,
    primaryManager: x.primary_manager === 1,
    skipLevel: x.skip_level === 1,
    departmentHead: x.department_head === 1,
    delegation,
    subjectJoinedOn: x.subject_joined_on as IsoDate | null,
    subjectDepartmentId: x.subject_department_id as string | null,
    roles,
  };
}

/** Whether an audited write with this key already committed (§7.1): its audit row carries the key (LL-04). */
export function replayRead(db: D1Database, idem: Idempotency): Stmt {
  return prepare(db, 'SELECT EXISTS (SELECT 1 FROM audit_event WHERE dedupe_key = :k) AS hit', { k: idemDedupeKey(idem) });
}

export const replayOf = (result: D1Result | undefined): boolean => (result?.results[0] as { hit: number } | undefined)?.hit === 1;

/** The subject's open items from other check-ins: what a draft carries forward (T5; B-04 statement 8). */
export function carriedRead(db: D1Database, recordId: string): Stmt {
  return prepare(
    db,
    `SELECT id FROM action_item
      WHERE subject_person_id = (SELECT subject_person_id FROM record WHERE id = :r) AND state = 'open' AND origin_record_id <> :r
      ORDER BY created_on, id`,
    { r: recordId },
  );
}

export const idsOf = (result: D1Result | undefined): string[] => ((result?.results ?? []) as { id: string }[]).map((x) => x.id);

export interface ItemRow {
  readonly id: string;
  readonly subjectPersonId: string;
  readonly owner: 'self' | 'manager';
  readonly state: 'open' | 'done' | 'dropped';
  readonly version: number;
  readonly dueOn: IsoDate | null;
  readonly carriedCount: number;
  readonly originRecordId: string;
  readonly createdOn: IsoDate;
}

/** API-010's item, without its text (content is read in the batch that writes, LL-27). */
export function itemRead(db: D1Database, itemId: string): Stmt {
  return prepare(
    db,
    `SELECT i.id, i.subject_person_id, i.owner, i.state, i.version, i.due_on, i.carried_count, i.origin_record_id, i.created_on,
       r.programme_id
     FROM action_item i JOIN record r ON r.id = i.origin_record_id WHERE i.id = :i`,
    { i: itemId },
  );
}

export function itemOf(result: D1Result | undefined): (ItemRow & { readonly programmeId: string }) | null {
  const x = result?.results[0] as Record<string, string | number | null> | undefined;
  if (x === undefined) return null;
  return {
    id: x.id as string,
    subjectPersonId: x.subject_person_id as string,
    owner: x.owner as ItemRow['owner'],
    state: x.state as ItemRow['state'],
    version: x.version as number,
    dueOn: x.due_on as IsoDate | null,
    carriedCount: x.carried_count as number,
    originRecordId: x.origin_record_id as string,
    createdOn: x.created_on as IsoDate,
    programmeId: x.programme_id as string,
  };
}
