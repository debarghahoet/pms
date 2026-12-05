// outputs/audit (08 §3.12): the append-only audit trail, its daily hash chain and the pseudonymous
// person references it uses (AZ-103 to AZ-105).
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, ref, withoutRowid } from './_table.ts';
import { AUDIT_ACTOR_TYPE, AUDIT_DECISION } from './enums.ts';

/** 06 §13.2: append-only; hot (LL-08); no foreign keys. */
export const auditEvent = sqliteTable(
  'audit_event',
  {
    seq: integer('seq').primaryKey(), // the rowid alias: orders the daily digest
    eventId: text('event_id').notNull(), // UUIDv4, not indexed
    occurredAt: instant('occurred_at').notNull(),
    actorType: text('actor_type', { enum: AUDIT_ACTOR_TYPE }).notNull(),
    actorPersonRef: text('actor_person_ref'), // person_ref.ref (AZ-105)
    onBehalfOfRef: text('on_behalf_of_ref'),
    sessionIdHash: text('session_id_hash'),
    requestId: text('request_id'),
    ipPrefix: text('ip_prefix'),
    uaHash: text('ua_hash'),
    action: text('action').notNull(), // 'checkin.view', 'outcome.release', … (zod-checked)
    resourceType: text('resource_type').notNull(),
    resourceIdsJson: text('resource_ids_json').notNull().default('[]'),
    subjectPersonRef: text('subject_person_ref'), // one subject per event (Handback b)
    programmeId: text('programme_id'),
    cycleId: text('cycle_id'),
    basis: text('basis'),
    grantId: text('grant_id'),
    decision: text('decision', { enum: AUDIT_DECISION }).notNull(),
    reasonCode: text('reason_code'),
    detailsJson: text('details_json').notNull().default('{}'), // allow-listed keys (AZ-103)
    dedupeKey: text('dedupe_key'), // 'read:…' (D71) or 'idem:…' (LL-04)
  },
  (t) => [
    ...checks(t),
    index('ix_audit_actor').on(t.actorPersonRef, t.seq),
    index('ix_audit_subject').on(t.subjectPersonRef, t.seq),
    uniqueIndex('ux_audit_dedupe').on(t.dedupeKey).where(sql`${t.dedupeKey} IS NOT NULL`),
  ],
);

/** AZ-104: the daily hash chain, recomputed weekly. */
export const auditDigest = withoutRowid(
  sqliteTable(
    'audit_digest',
    {
      dayIst: bizDate('day_ist').primaryKey(),
      firstSeq: integer('first_seq').notNull(),
      lastSeq: integer('last_seq').notNull(),
      eventCount: integer('event_count').notNull(),
      prevChainSha256: text('prev_chain_sha256').notNull(),
      chainSha256: text('chain_sha256').notNull(), // built 500 events a tick (§9.3)
      computedAt: instant('computed_at').notNull(),
      recomputedAt: instant('recomputed_at'),
      recomputeOk: flag('recompute_ok'),
    },
    (t) => [...checks(t), isDate(t.dayIst), isInstant(t.recomputedAt)],
  ),
);

/** AZ-105: the pseudonymous reference audit uses. */
export const personRef = withoutRowid(
  sqliteTable(
    'person_ref',
    {
      ref: text('ref').primaryKey(), // a random UUIDv4
      personId: ref('person_id', 'person').notNull().unique('uq_person_ref_person_id'),
      createdAt: instant('created_at').notNull(),
      anonymisedAt: instant('anonymised_at'),
    },
    (t) => [...checks(t), isInstant(t.anonymisedAt)],
  ),
);
