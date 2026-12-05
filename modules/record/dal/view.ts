// The reads behind a record's view (08 §6.5; 09 SCR-04, SCR-05). `content` says whether the view may carry content:
// a metadata view's statements select no content column at all (LL-28), and a full view's run in the batch that
// audits them (LL-27).
import { prepare, type Stmt } from '@pms/platform/db';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import type { ItemRow } from './facts.ts';

export interface VersionRow {
  readonly seq: number;
  readonly recordOn: IsoDate;
  readonly submittedAt: IsoInstant;
  readonly submittedBy: string;
  readonly onBehalfOf: string | null;
  readonly amendReasonCode: string | null;
  /** The sealed content of the version asked for; null for the others and in a metadata view. */
  readonly contentCt: string | null;
}

/** Every version's summary; `contentSeq`'s content too (the current one, or API-020's). */
export function versionsRead(db: D1Database, recordId: string, contentSeq: number | null): Stmt {
  return prepare(
    db,
    `SELECT seq, record_on, submitted_at, submitted_by_person_id, on_behalf_of_person_id, amend_reason_code,
       CASE WHEN seq = :cs THEN content_ct END AS content_ct
     FROM record_version WHERE record_id = :r ORDER BY seq`,
    { r: recordId, cs: contentSeq },
  );
}

export function versionsOf(result: D1Result | undefined): VersionRow[] {
  return ((result?.results ?? []) as Record<string, string | number | null>[]).map((x) => ({
    seq: x.seq as number,
    recordOn: x.record_on as IsoDate,
    submittedAt: x.submitted_at as IsoInstant,
    submittedBy: x.submitted_by_person_id as string,
    onBehalfOf: x.on_behalf_of_person_id as string | null,
    amendReasonCode: x.amend_reason_code as string | null,
    contentCt: x.content_ct as string | null,
  }));
}

export interface AckRow {
  readonly id: string;
  readonly acknowledgedAt: IsoInstant;
  readonly commentCt: string | null;
}

/** The acknowledgement of the current version, if any (one per version, D87). */
export function ackRead(db: D1Database, recordId: string, content: boolean): Stmt {
  return prepare(
    db,
    `SELECT a.id, a.acknowledged_at, ${content ? 'a.comment_ct' : 'NULL'} AS comment_ct
     FROM acknowledgement a JOIN record r ON r.id = a.target_id
     WHERE a.target_type = 'record' AND a.target_id = :r AND a.target_seq = r.current_seq`,
    { r: recordId },
  );
}

export function ackOf(result: D1Result | undefined): AckRow | null {
  const x = result?.results[0] as Record<string, string | null> | undefined;
  return x === undefined ? null : { id: x.id as string, acknowledgedAt: x.acknowledged_at as IsoInstant, commentCt: x.comment_ct ?? null };
}

/** The author's draft (AZ-55 a). */
export function draftRead(db: D1Database, recordId: string): Stmt {
  return prepare(db, 'SELECT draft_ct FROM record WHERE id = :r', { r: recordId });
}

export const draftOf = (result: D1Result | undefined): string | null => (result?.results[0] as { draft_ct: string | null } | undefined)?.draft_ct ?? null;

const ITEM_COLUMNS = 'id, subject_person_id, owner, state, version, text_ct, due_on, carried_count, origin_record_id, created_on';

export type ItemWithText = ItemRow & { readonly textCt: string };

/**
 * The items a check-in shows: those it raised or closed, and the subject's open ones (a draft's carried items, and
 * the open items its versions list). An item a version lists that has since closed elsewhere is read by id after.
 */
export function itemsRead(db: D1Database, recordId: string, subjectPersonId: string): Stmt {
  return prepare(
    db,
    `SELECT ${ITEM_COLUMNS} FROM action_item
      WHERE subject_person_id = :s AND (state = 'open' OR origin_record_id = :r OR closed_in_record_id = :r)
      ORDER BY created_on, id`,
    { r: recordId, s: subjectPersonId },
  );
}

export function itemsByIdRead(db: D1Database, ids: readonly string[]): Stmt {
  return prepare(db, `SELECT ${ITEM_COLUMNS} FROM action_item WHERE id IN (SELECT value FROM json_each(:ids)) ORDER BY created_on, id`, {
    ids: JSON.stringify(ids),
  });
}

export function itemsOf(result: D1Result | undefined): ItemWithText[] {
  return ((result?.results ?? []) as Record<string, string | number | null>[]).map((x) => ({
    id: x.id as string,
    subjectPersonId: x.subject_person_id as string,
    owner: x.owner as ItemRow['owner'],
    state: x.state as ItemRow['state'],
    version: x.version as number,
    textCt: x.text_ct as string,
    dueOn: x.due_on as IsoDate | null,
    carriedCount: x.carried_count as number,
    originRecordId: x.origin_record_id as string,
    createdOn: x.created_on as IsoDate,
  }));
}

/** Display names (directory metadata, 06 §12.1): the people named, and everyone who submitted a version. */
export function peopleRead(db: D1Database, recordId: string, ids: readonly string[]): Stmt {
  return prepare(
    db,
    `SELECT id, display_name FROM person
      WHERE id IN (SELECT value FROM json_each(:ids))
         OR id IN (SELECT submitted_by_person_id FROM record_version WHERE record_id = :r)
         OR id IN (SELECT on_behalf_of_person_id FROM record_version WHERE record_id = :r)`,
    { r: recordId, ids: JSON.stringify(ids) },
  );
}

export function peopleOf(result: D1Result | undefined): Map<string, string> {
  return new Map(((result?.results ?? []) as { id: string; display_name: string }[]).map((x) => [x.id, x.display_name]));
}

export interface AudienceRow {
  readonly relation: 'primary_manager' | 'delegate' | 'department_head' | 'skip_level';
  readonly personId: string;
  readonly displayName: string;
  readonly until: IsoDate | null;
  readonly unit: { readonly id: string; readonly name: string } | null;
}

/**
 * Who holds each relationship to the subject today, for 09 §3.6's "Visible to" line (AZ-41): the primary manager,
 * delegates whose cover reaches the record's date, the department's head and the skip-level.
 */
export function audienceRead(db: D1Database, subjectPersonId: string, recordOn: IsoDate, today: IsoDate): Stmt {
  return prepare(
    db,
    `SELECT 'primary_manager' AS relation, p.id, p.display_name, NULL AS until, NULL AS unit_id, NULL AS unit_name
       FROM org_ancestor oa JOIN person p ON p.id = oa.ancestor_id WHERE oa.descendant_id = :s AND oa.depth = 1
     UNION ALL
     SELECT 'delegate', p.id, p.display_name, d.valid_to, NULL, NULL
       FROM delegation d JOIN person p ON p.id = d.delegate_person_id
      WHERE d.subject_person_id = :s AND d.state = 'active' AND d.valid_from <= :today AND d.valid_to >= :today
        AND d.covers_from <= :on
     UNION ALL
     SELECT 'department_head', p.id, p.display_name, NULL, u.id, u.name
       FROM person sp JOIN org_unit_head h ON h.org_unit_id = sp.department_id JOIN org_unit u ON u.id = h.org_unit_id
       JOIN person p ON p.id = h.head_person_id
      WHERE sp.id = :s AND h.valid_from <= :today AND (h.valid_to IS NULL OR h.valid_to >= :today)
     UNION ALL
     SELECT 'skip_level', p.id, p.display_name, NULL, NULL, NULL
       FROM org_ancestor oa JOIN person p ON p.id = oa.ancestor_id WHERE oa.descendant_id = :s AND oa.depth = 2`,
    { s: subjectPersonId, on: recordOn, today },
  );
}

export function audienceOf(result: D1Result | undefined): AudienceRow[] {
  return ((result?.results ?? []) as Record<string, string | null>[]).map((x) => ({
    relation: x.relation as AudienceRow['relation'],
    personId: x.id as string,
    displayName: x.display_name as string,
    until: x.until as IsoDate | null,
    unit: x.unit_id === null ? null : { id: x.unit_id as string, name: x.unit_name as string },
  }));
}
