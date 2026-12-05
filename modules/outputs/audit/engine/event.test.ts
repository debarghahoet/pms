// The event checks, the row and the de-duplication keys (06 §13.2, 08 §3.12, AZ-103, LL-04, D71).
import { idemDedupeKey } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import type { IsoInstant } from '@pms/platform/time';
import { describe, expect, it } from 'vitest';
import { type AuditEvent, auditRow, type Dedupe, ignoresRepeat } from './event.ts';
import { sha256Hex } from './sha256.ts';

const EVENT_ID = '0b6f0f8e-7f0e-4c1a-9d55-3e7c2f8b1a01';
const ACTOR = '5f1d2c3b-4a59-4687-9e2d-1c3b4a596877';
const SUBJECT = '6a2e3d4c-5b6a-4798-8f3e-2d4c5b6a7988';
const OTHER = '7b3f4e5d-6c7b-48a9-a04f-3e5d6c7b8a99';
const RECORD = '8c405f6e-7d8c-49ba-b150-4f6e7d8c9baa';
const AT = '2027-01-12T05:00:00.000Z' as IsoInstant;

const base: AuditEvent = {
  at: AT,
  actor: { type: 'person', ref: ACTOR },
  context: { requestId: 'req-1' },
  action: 'checkin.submit',
  resource: { type: 'record', ids: [RECORD] },
  subjectPersonId: SUBJECT,
};
const view: AuditEvent = { ...base, action: 'checkin.view' };
const none: Dedupe = { kind: 'none' };

function reason(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof AppError) {
      expect(e.code).toBe('INTERNAL');
      return e.reason;
    }
    throw e;
  }
  return undefined;
}

describe('auditRow builds the §3.12 row', () => {
  it('maps every field and fills the defaults', () => {
    expect(auditRow(base, EVENT_ID, none)).toEqual({
      eventId: EVENT_ID,
      occurredAt: AT,
      actorType: 'person',
      actorRef: ACTOR,
      onBehalfOfPersonId: null,
      sessionIdHash: null,
      requestId: 'req-1',
      ipPrefix: null,
      uaHash: null,
      action: 'checkin.submit',
      resourceType: 'record',
      resourceIdsJson: JSON.stringify([RECORD]),
      subjectPersonId: SUBJECT,
      programmeId: null,
      cycleId: null,
      basis: null,
      grantId: null,
      decision: 'allow',
      reasonCode: null,
      detailsJson: '{}',
      dedupeKey: null,
    });
  });

  it('keeps the optional fields it is given', () => {
    const row = auditRow(
      {
        ...base,
        actor: { type: 'person', ref: ACTOR, onBehalfOfPersonId: OTHER },
        context: { requestId: 'req-2', sessionIdHash: 'c'.repeat(64), ipPrefix: '2001:db8:85a3::/48', uaHash: 'd'.repeat(64) },
        programmeId: OTHER,
        cycleId: SUBJECT,
        basis: 'delegate',
        grantId: RECORD,
        decision: 'deny',
        reasonCode: 'window_closed',
        details: { fields: ['summary'], rows: 3 },
      },
      EVENT_ID,
      none,
    );
    expect(row).toMatchObject({
      onBehalfOfPersonId: OTHER,
      sessionIdHash: 'c'.repeat(64),
      ipPrefix: '2001:db8:85a3::/48',
      uaHash: 'd'.repeat(64),
      programmeId: OTHER,
      cycleId: SUBJECT,
      basis: 'delegate',
      grantId: RECORD,
      decision: 'deny',
      reasonCode: 'window_closed',
      detailsJson: '{"fields":["summary"],"rows":3}',
    });
  });

  it('writes system and break-glass actors as their type, with no person ref for the system', () => {
    expect(auditRow({ ...base, actor: { type: 'system' } }, EVENT_ID, none)).toMatchObject({ actorType: 'system', actorRef: null });
    expect(auditRow({ ...base, actor: { type: 'break_glass', ref: ACTOR } }, EVENT_ID, none)).toMatchObject({ actorType: 'break_glass', actorRef: ACTOR });
  });
});

describe('auditRow refuses a malformed event as a caller bug (INTERNAL)', () => {
  const cases: [string, AuditEvent, string, Dedupe?][] = [
    ['an action off the allow-list', { ...base, action: 'checkin.peek' as AuditEvent['action'] }, 'audit_action_unknown'],
    ['an instant that is not UTC with milliseconds', { ...base, at: '2027-01-12T05:00:00Z' as IsoInstant }, 'audit_instant'],
    ['a person actor without a ref', { ...base, actor: { type: 'person', ref: 'not-a-ref' } }, 'audit_actor_ref'],
    ['a break-glass actor without a ref', { ...base, actor: { type: 'break_glass', ref: '' } }, 'audit_actor_ref'],
    ['an unknown actor type', { ...base, actor: { type: 'robot' } as unknown as AuditEvent['actor'] }, 'audit_actor_type'],
    ['an on-behalf-of person that is not an id', { ...base, actor: { type: 'person', ref: ACTOR, onBehalfOfPersonId: 'x' } }, 'audit_person_id'],
    ['a subject that is not an id', { ...base, subjectPersonId: 'Person A' }, 'audit_person_id'],
    ['a programme id that is not an id', { ...base, programmeId: 'tech' }, 'audit_id'],
    ['a cycle id that is not an id', { ...base, cycleId: '2027-01' }, 'audit_id'],
    ['a grant id that is not an id', { ...base, grantId: '1' }, 'audit_id'],
    ['a basis that is not a code', { ...base, basis: 'Primary manager' }, 'audit_code'],
    ['a reason that is not a code', { ...base, reasonCode: 'because I said so' }, 'audit_code'],
    ['an unknown decision', { ...base, decision: 'maybe' as NonNullable<AuditEvent['decision']> }, 'audit_decision'],
    ['a request id with spaces', { ...base, context: { requestId: 'req 1' } }, 'audit_context'],
    ['a session hash that is not SHA-256 hex', { ...base, context: { requestId: 'r', sessionIdHash: 'abc' } }, 'audit_context'],
    ['a user-agent hash that is not SHA-256 hex', { ...base, context: { requestId: 'r', uaHash: 'Mozilla/5.0' } }, 'audit_context'],
    ['a full IP address instead of its prefix', { ...base, context: { requestId: 'r', ipPrefix: '203.0.113.7' } }, 'audit_context'],
    ['a resource type that is not a code', { ...base, resource: { type: 'Record', ids: [RECORD] } }, 'audit_resource'],
    ['a resource id with spaces', { ...base, resource: { type: 'record', ids: ['a b'] } }, 'audit_resource'],
    ['a repeated resource id', { ...base, resource: { type: 'record', ids: [RECORD, RECORD] } }, 'audit_resource'],
    ['more than 100 resource ids', { ...base, resource: { type: 'record', ids: Array.from({ length: 101 }, (_, i) => `r${i}`) } }, 'audit_resource'],
    ['a details key off the allow-list (AZ-103)', { ...base, details: { comment: 'x' } as unknown as NonNullable<AuditEvent['details']> }, 'audit_details_key'],
  ];
  it.each(cases)('%s', (_, event, expected, dedupe = none) => {
    expect(reason(() => auditRow(event, EVENT_ID, dedupe))).toBe(expected);
  });

  it('refuses an event id that is not a UUIDv4', () => {
    expect(reason(() => auditRow(base, 'event-1', none))).toBe('audit_event_id');
  });
});

describe('idem: a write carries its Idempotency-Key (LL-04, §7.1)', () => {
  const idem = { actorRef: ACTOR, key: '9d516a7f-8e9d-4acb-8261-5a7f8e9dacbb' };

  it('is the key runBatch looks up on a replay, and a repeat must fail rather than be skipped', () => {
    const dedupe: Dedupe = { kind: 'idem', idem };
    expect(auditRow(base, EVENT_ID, dedupe).dedupeKey).toBe(idemDedupeKey(idem));
    expect(ignoresRepeat(dedupe)).toBe(false);
  });

  it("refuses a key that isn't the actor's own, or a system actor", () => {
    expect(reason(() => auditRow({ ...base, actor: { type: 'person', ref: OTHER } }, EVENT_ID, { kind: 'idem', idem }))).toBe('audit_idem_actor');
    expect(reason(() => auditRow({ ...base, actor: { type: 'system' } }, EVENT_ID, { kind: 'idem', idem }))).toBe('audit_idem_actor');
  });

  it('refuses a key that is not a UUIDv4, and a content read', () => {
    expect(reason(() => auditRow(base, EVENT_ID, { kind: 'idem', idem: { actorRef: ACTOR, key: 'retry-1' } }))).toBe('audit_idem_key');
    expect(reason(() => auditRow(view, EVENT_ID, { kind: 'idem', idem }))).toBe('audit_read_action');
  });
});

describe('job: a job event carries its natural key (§5.1, §5.2, §9.3)', () => {
  const system: AuditEvent = { ...base, actor: { type: 'system' }, action: 'window.close', subjectPersonId: SUBJECT };

  it('is job:<JOB-xx>:<parts>, and a repeat is skipped', () => {
    const dedupe: Dedupe = { kind: 'job', job: 'JOB-03', parts: [RECORD, '2027-01-12T00:05+05:30'] };
    expect(auditRow(system, EVENT_ID, dedupe).dedupeKey).toBe(`job:JOB-03:${RECORD}:2027-01-12T00:05+05:30`);
    expect(ignoresRepeat(dedupe)).toBe(true);
  });

  it('refuses a person actor, a malformed job id, no parts, a part with spaces, and a content read', () => {
    expect(reason(() => auditRow(base, EVENT_ID, { kind: 'job', job: 'JOB-03', parts: ['a'] }))).toBe('audit_job_actor');
    expect(reason(() => auditRow(system, EVENT_ID, { kind: 'job', job: 'JOB-3', parts: ['a'] }))).toBe('audit_job_key');
    expect(reason(() => auditRow(system, EVENT_ID, { kind: 'job', job: 'JOB-03', parts: [] }))).toBe('audit_job_key');
    expect(reason(() => auditRow(system, EVENT_ID, { kind: 'job', job: 'JOB-03', parts: ['a b'] }))).toBe('audit_job_key');
    expect(reason(() => auditRow({ ...system, action: 'goal.view' }, EVENT_ID, { kind: 'job', job: 'JOB-03', parts: ['a'] }))).toBe('audit_read_action');
  });
});

describe('none: written once, with no key', () => {
  it('has no key, and a `.view` is refused because a content read takes D71 (§6.7)', () => {
    expect(auditRow(base, EVENT_ID, none).dedupeKey).toBeNull();
    expect(ignoresRepeat(none)).toBe(false);
    expect(reason(() => auditRow(view, EVENT_ID, none))).toBe('audit_read_action');
  });

  it('refuses an unknown dedupe kind', () => {
    expect(reason(() => auditRow(base, EVENT_ID, { kind: 'sometimes' } as unknown as Dedupe))).toBe('audit_dedupe_kind');
  });
});

describe('read: content reads take the policy obligation (D71)', () => {
  const participantDay: Dedupe = { kind: 'read', mode: 'participant_day' };
  const perRequest: Dedupe = { kind: 'read', mode: 'per_request' };

  it('a non-participant read is one event per request: no key', () => {
    expect(auditRow(view, EVENT_ID, perRequest).dedupeKey).toBeNull();
    expect(ignoresRepeat(perRequest)).toBe(true);
  });

  it("a participant's read is keyed by IST day, actor, action and record, and a repeat is skipped", () => {
    expect(auditRow(view, EVENT_ID, participantDay).dedupeKey).toBe(`read:2027-01-12:${ACTOR}:checkin.view:record:${RECORD}`);
    expect(ignoresRepeat(participantDay)).toBe(true);
  });

  it('the IST day turns at 18:30 UTC', () => {
    const before = auditRow({ ...view, at: '2027-01-12T18:29:59.999Z' as IsoInstant }, EVENT_ID, participantDay).dedupeKey;
    const after = auditRow({ ...view, at: '2027-01-12T18:30:00.000Z' as IsoInstant }, EVENT_ID, participantDay).dedupeKey;
    expect(before).toContain(':2027-01-12:');
    expect(after?.startsWith('read:2027-01-13:')).toBe(true);
  });

  it('a different action or record is a different event the same day', () => {
    const key = auditRow(view, EVENT_ID, participantDay).dedupeKey;
    expect(auditRow({ ...view, action: 'goal.view' }, EVENT_ID, participantDay).dedupeKey).not.toBe(key);
    expect(auditRow({ ...view, resource: { type: 'record', ids: [OTHER] } }, EVENT_ID, participantDay).dedupeKey).not.toBe(key);
  });

  it('a set of records is named by the SHA-256 of its sorted ids, whatever their order', () => {
    const ids = [RECORD, OTHER, SUBJECT];
    const key = auditRow({ ...view, resource: { type: 'record', ids } }, EVENT_ID, participantDay).dedupeKey;
    const shuffled = auditRow({ ...view, resource: { type: 'record', ids: [SUBJECT, RECORD, OTHER] } }, EVENT_ID, participantDay).dedupeKey;
    expect(key).toBe(`read:2027-01-12:${ACTOR}:checkin.view:record:sha256:${sha256Hex([...ids].sort().join('\n'))}`);
    expect(shuffled).toBe(key);
  });

  it('only a participant reading in their own name collapses: never a delegate, a grant, break-glass, the system or a denial', () => {
    const refused: AuditEvent[] = [
      { ...view, actor: { type: 'person', ref: ACTOR, onBehalfOfPersonId: OTHER } },
      { ...view, grantId: OTHER },
      { ...view, actor: { type: 'break_glass', ref: ACTOR } },
      { ...view, actor: { type: 'system' } },
      { ...view, decision: 'deny' },
      { ...view, decision: 'not_found' },
    ];
    for (const event of refused) expect(reason(() => auditRow(event, EVENT_ID, participantDay))).toBe('audit_read_not_participant');
    for (const event of refused) expect(auditRow(event, EVENT_ID, perRequest).dedupeKey).toBeNull();
  });

  it('refuses a participant read of no record, an action that is not a `.view`, and an unknown mode', () => {
    expect(reason(() => auditRow({ ...view, resource: { type: 'record', ids: [] } }, EVENT_ID, participantDay))).toBe('audit_resource');
    expect(reason(() => auditRow(base, EVENT_ID, participantDay))).toBe('audit_read_action');
    expect(reason(() => auditRow(view, EVENT_ID, { kind: 'read', mode: 'per_day' } as unknown as Dedupe))).toBe('audit_read_dedupe');
  });
});
