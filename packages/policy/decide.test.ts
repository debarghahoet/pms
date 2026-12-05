// WI-LL-09's check-in rows (06 §12.1, §12.2; 08 §6.2): the subject, primary manager, delegate, department head and
// assigned reviewer across API-010, API-012 and API-014 to API-020, then each rule on its own. Ids are synthetic.
import { describe, expect, it } from 'vitest';
import { RECORD_ENDPOINTS } from '@pms/contracts/api';
import { type Audience, CONTENT_CEILING } from '@pms/contracts/config';
import { AppError } from '@pms/platform/errors';
import { type IsoDate, type IsoInstant, isIsoDate } from '@pms/platform/time';
import { CHECKIN_ACTIONS, CHECKIN_ENDPOINT_POLICY, decide, decideCheckin } from './decide.ts';
import { contentCeiling } from './matrix.ts';
import type {
  AccessMode,
  ActionItemFacts,
  CheckinAssignmentFacts,
  CheckinFacts,
  CheckinRecordFacts,
  Decision,
  Principal,
  PrincipalRole,
  Rel,
  Role,
  RoleScope,
} from './types.ts';

const NOW = '2026-12-05T06:30:00.000Z' as IsoInstant; // 12:00 IST
function day(s: string): IsoDate {
  if (!isIsoDate(s)) throw new Error(`not a date: ${s}`);
  return s;
}
/** tech-growth-checkins.yaml (D56's proposal) and monthly-checkins.yaml. */
const TECH: readonly Audience[] = ['self', 'primary_manager', 'delegate', 'department_head'];
const MONTHLY: readonly Audience[] = ['self', 'primary_manager', 'delegate'];

const WHO = ['subject', 'manager', 'delegate', 'head', 'reviewer', 'outsider'] as const;
type Who = (typeof WHO)[number];
/** Each one's relationships to the subject, as `relationshipFacts` reads them. The manager is accountable for the
 *  check-in assignment, so is also its assigned reviewer; the head is the skip-level too. */
const RELS: Readonly<Record<Who, readonly Rel[]>> = {
  subject: [],
  manager: ['primary_manager', 'assigned_reviewer'],
  delegate: ['delegate'],
  head: ['department_head', 'skip_level'],
  reviewer: ['assigned_reviewer'],
  outsider: [],
};
const COVERS_FROM = day('2026-11-01');

function principal(who: Who | string, o: { roles?: readonly PrincipalRole[]; status?: 'active' | 'on_notice'; mode?: AccessMode } = {}): Principal {
  return { personId: who, status: o.status ?? 'active', roles: o.roles ?? [], sessionIdHash: '0'.repeat(64), mode: o.mode ?? 'normal' };
}
const role = (r: Role, scope: RoleScope = {}): PrincipalRole => ({ role: r, scope, validTo: null });

const record = (o: Partial<CheckinRecordFacts> = {}): CheckinRecordFacts => ({
  type: 'checkin',
  subjectId: 'subject',
  authorId: 'manager',
  delegatorId: null,
  programmeId: 'programme-tech',
  recordOn: day('2026-12-03'),
  state: 'submitted',
  currentSeq: 1,
  checkinContent: TECH,
  ...o,
});
const draft = (o: Partial<CheckinRecordFacts> = {}) => record({ state: 'draft', currentSeq: 0, ...o });
const assignment = (o: Partial<CheckinAssignmentFacts> = {}): CheckinAssignmentFacts => ({
  type: 'checkin_assignment',
  subjectId: 'subject',
  programmeId: 'programme-tech',
  checkinContent: TECH,
  ...o,
});
const actionItem = (o: Partial<ActionItemFacts> = {}): ActionItemFacts => ({
  type: 'action_item',
  subjectId: 'subject',
  programmeId: 'programme-tech',
  createdOn: day('2026-12-03'),
  checkinContent: TECH,
  ...o,
});

function facts(who: Who, resource: CheckinFacts['resource'], o: Partial<CheckinFacts> = {}): CheckinFacts {
  const rels = new Set<Rel>(RELS[who]);
  return {
    rels,
    delegationCoversFrom: rels.has('delegate') ? COVERS_FROM : null,
    subjectDepartmentId: 'department-tech',
    currentPeriodFrom: day('2025-01-01'),
    resource,
    ...o,
  };
}

/** A decision in one word: the basis allowed, `403:<reason>`, `503:<code>` or `404`. */
function brief(d: Decision): string {
  if (d.effect === 'allow') return d.basis;
  if (d.effect === 'not_found') return '404';
  return d.code === 'FORBIDDEN' ? `403:${d.reason}` : `503:${d.code}`;
}

type Api = keyof typeof CHECKIN_ENDPOINT_POLICY;
/** The resource each endpoint decides on: the edits and the submit on the manager's draft, the rest on their submitted record. */
const RESOURCE: Readonly<Record<Api, () => CheckinFacts['resource']>> = {
  'API-010': () => actionItem(),
  'API-012': () => assignment(),
  'API-014': () => record(),
  'API-015': () => draft(),
  'API-016': () => draft(),
  'API-017': () => draft(),
  'API-018': () => record(),
  'API-019': () => record(),
  'API-020': () => record(),
};

describe('the five bases across the check-in endpoints (Tech programme, the delegation covering the record)', () => {
  const I = '403:insufficient';
  const EXPECTED: Readonly<Record<Api, Readonly<Record<Who, string>>>> = {
    // 06 §12.1: Self marks their own action items; everyone else edits them through the check-in
    'API-010': { subject: 'self', manager: I, delegate: I, head: I, reviewer: I, outsider: '404' },
    // B-03: the manager or the active delegate starts
    'API-012': { subject: I, manager: 'primary_manager', delegate: 'delegate', head: I, reviewer: I, outsider: '404' },
    // the reviewer outside a rating window reads metadata (06 §12.1 "Check-in metadata and completion")
    'API-014': { subject: 'self', manager: 'primary_manager', delegate: 'delegate', head: 'department_head', reviewer: 'assigned_reviewer', outsider: '404' },
    // a draft is its author's alone (AZ-55 a)
    'API-015': { subject: I, manager: 'primary_manager', delegate: I, head: I, reviewer: I, outsider: '404' },
    'API-016': { subject: I, manager: 'primary_manager', delegate: I, head: I, reviewer: I, outsider: '404' },
    'API-017': { subject: I, manager: 'primary_manager', delegate: I, head: I, reviewer: I, outsider: '404' },
    // B-08: the author amends; the delegate may edit but didn't write this one
    'API-018': { subject: I, manager: 'primary_manager', delegate: '403:not_author', head: I, reviewer: I, outsider: '404' },
    // B-07: the subject acknowledges
    'API-019': { subject: 'self', manager: I, delegate: I, head: I, reviewer: I, outsider: '404' },
    // a version is content: a metadata reader is refused
    'API-020': { subject: 'self', manager: 'primary_manager', delegate: 'delegate', head: 'department_head', reviewer: '403:content_needed', outsider: '404' },
  };

  for (const api of Object.keys(EXPECTED) as Api[]) {
    it.each(WHO)(`${api}: %s`, (who) => {
      expect(brief(decideCheckin(api, principal(who), facts(who, RESOURCE[api]()), NOW))).toBe(EXPECTED[api][who]);
    });
  }
});

describe('what a reader gets (API-014)', () => {
  const read = (who: Who, r: CheckinRecordFacts = record(), o: Partial<CheckinFacts> = {}) => decideCheckin('API-014', principal(who), facts(who, r, o), NOW);

  it('gives content to those with a content cell, without the draft or carried items unless they wrote it, and audits the read (D71)', () => {
    expect(read('subject')).toEqual({
      effect: 'allow',
      basis: 'self',
      level: 'C',
      view: 'full',
      redact: ['draft', 'carriedActionItems'],
      obligations: [{ kind: 'audit_read', dedupe: 'participant_day' }],
    });
    expect(read('manager')).toMatchObject({ level: 'E', view: 'full', redact: [], obligations: [{ kind: 'audit_read', dedupe: 'participant_day' }] });
    expect(read('delegate')).toMatchObject({ level: 'E', view: 'full', obligations: [{ kind: 'audit_read', dedupe: 'per_request' }] });
    expect(read('head')).toMatchObject({ level: 'R', view: 'full', obligations: [{ kind: 'audit_read', dedupe: 'per_request' }] });
  });

  it('gives metadata without the concern flag, and audits nothing, when the cell stops at M (06 §7.1)', () => {
    expect(read('reviewer')).toEqual({ effect: 'allow', basis: 'assigned_reviewer', level: 'M', view: 'metadata', redact: ['concernFlag'], obligations: [] });
  });

  it("follows the programme's list for the skip-level and department head (AZ-36, D56)", () => {
    expect(read('head', record({ checkinContent: MONTHLY }))).toMatchObject({ basis: 'department_head', view: 'metadata' });
    expect(decideCheckin('API-020', principal('head'), facts('head', record({ checkinContent: MONTHLY })), NOW)).toMatchObject({ reason: 'content_needed' });
    // an absent list names nobody, so both stay at metadata; one that names the skip-level gives it content
    expect(read('head', record({ checkinContent: undefined }))).toMatchObject({ view: 'metadata' });
    expect(read('head', record({ checkinContent: ['self', 'primary_manager', 'skip_level'] }))).toMatchObject({ basis: 'skip_level', view: 'full' });
    // the list never narrows Self, the manager or the delegate
    for (const who of ['subject', 'manager', 'delegate'] as const) expect(read(who, record({ checkinContent: undefined }))).toMatchObject({ view: 'full' });
  });

  it('gives the assigned reviewer content while their rating window is open, in any programme (AZ-55 e)', () => {
    for (const list of [TECH, MONTHLY]) {
      expect(read('reviewer', record({ checkinContent: list }), { reviewerWindowOpen: true })).toMatchObject({
        basis: 'assigned_reviewer',
        level: 'R',
        view: 'full',
        obligations: [{ kind: 'audit_read', dedupe: 'per_request' }],
      });
    }
  });

  it("keeps a draft's content with its author until a version is submitted (AZ-55 a)", () => {
    expect(read('manager', draft())).toMatchObject({ view: 'full', redact: [] });
    for (const who of ['subject', 'delegate', 'head'] as const) expect(read(who, draft())).toMatchObject({ view: 'metadata', redact: ['concernFlag'] });
    // once a version exists, an amendment's draft is still the author's
    expect(read('subject', record({ currentSeq: 2 }))).toMatchObject({ view: 'full', redact: ['draft', 'carriedActionItems'] });
  });

  it("gives the delegate content only from the delegation's covers_from (06 §8)", () => {
    expect(read('delegate', record({ recordOn: day('2026-10-31') }))).toMatchObject({ basis: 'delegate', view: 'metadata' });
    expect(read('delegate', record({ recordOn: COVERS_FROM }))).toMatchObject({ view: 'full' });
    expect(decideCheckin('API-018', principal('delegate'), facts('delegate', record({ authorId: 'delegate', recordOn: day('2026-10-31') })), NOW)).toMatchObject({
      reason: 'insufficient',
    });
  });

  it('ranks by level, then 06 §5.4\'s order: Self, relationships, roles', () => {
    expect(read('head', record({ checkinContent: [...TECH, 'skip_level'] }))).toMatchObject({ basis: 'department_head' });
    const managerAndHead = facts('manager', record(), { rels: new Set<Rel>(['primary_manager', 'department_head']) });
    expect(decide(principal('manager'), 'record.read', managerAndHead, NOW)).toMatchObject({ basis: 'primary_manager', level: 'E' });
    const managerWithRole = principal('manager', { roles: [role('hr_admin')] });
    expect(decide(managerWithRole, 'record.read', facts('manager', record()), NOW)).toMatchObject({ basis: 'primary_manager' });
  });
});

describe('the rules that hold for every cell', () => {
  it('H2: a lock stops every action with MAINTENANCE; read-only stops the writes with READ_ONLY_MODE', () => {
    for (const api of Object.keys(CHECKIN_ENDPOINT_POLICY) as Api[]) {
      const locked = principal('manager', { mode: 'locked' });
      expect(brief(decideCheckin(api, locked, facts('manager', RESOURCE[api]()), NOW))).toBe('503:MAINTENANCE');
      const readOnly = brief(decideCheckin(api, principal('manager', { mode: 'read_only' }), facts('manager', RESOURCE[api]()), NOW));
      expect(readOnly).toBe(CHECKIN_ENDPOINT_POLICY[api].action === 'record.read' ? 'primary_manager' : '503:READ_ONLY_MODE');
    }
  });

  it('AZ-03: on their own records a person has only Self, whatever else they hold', () => {
    const hrSubject = principal('subject', { roles: [role('hr_admin')] });
    const own = facts('subject', draft(), { rels: new Set<Rel>(['primary_manager']) });
    expect(decide(hrSubject, 'record.read', own, NOW)).toMatchObject({ basis: 'self', view: 'metadata' });
    expect(brief(decide(hrSubject, 'record.edit', own, NOW))).toBe('403:insufficient');
  });

  it('H11: someone on notice holds no delegate basis', () => {
    expect(brief(decideCheckin('API-014', principal('delegate', { status: 'on_notice' }), facts('delegate', record()), NOW))).toBe('404');
    expect(brief(decideCheckin('API-014', principal('manager', { status: 'on_notice' }), facts('manager', record()), NOW))).toBe('primary_manager');
  });

  it("AZ-34: before the subject's current joining date only an HR admin reaches, and only metadata", () => {
    const earlier = { currentPeriodFrom: day('2026-12-04') };
    for (const who of WHO) expect(brief(decideCheckin('API-014', principal(who), facts(who, record(), earlier), NOW))).toBe('404');
    const hr = principal('hr', { roles: [role('hr_admin')] });
    expect(decideCheckin('API-014', hr, facts('outsider', record(), earlier), NOW)).toMatchObject({ basis: 'hr_admin', view: 'metadata' });
    expect(brief(decideCheckin('API-014', hr, facts('outsider', record(), { currentPeriodFrom: null }), NOW))).toBe('hr_admin');
    const hrbp = principal('hrbp', { roles: [role('hrbp', { departments: ['department-tech'] })] });
    expect(brief(decideCheckin('API-014', hrbp, facts('outsider', record(), earlier), NOW))).toBe('404');
  });

  it('roles: HR admin metadata; HRBP in scope; the programme owner in their programme; System admin is refused; the rest get nothing', () => {
    const as = (roles: PrincipalRole[]) => brief(decideCheckin('API-014', principal('someone', { roles }), facts('outsider', record()), NOW));
    expect(decideCheckin('API-014', principal('hr', { roles: [role('hr_admin')] }), facts('outsider', record()), NOW)).toMatchObject({
      level: 'M',
      view: 'metadata',
      obligations: [],
    });
    expect(as([role('hrbp', { departments: ['department-tech'] })])).toBe('hrbp');
    expect(as([role('hrbp', { departments: ['department-product'] })])).toBe('404');
    expect(as([role('programme_owner', { programmes: ['programme-tech'] })])).toBe('programme_owner');
    expect(as([role('programme_owner', { programmes: ['programme-product'] })])).toBe('404');
    expect(as([role('system_admin')])).toBe('403:insufficient'); // technical metadata only, which no check-in view is
    for (const r of ['leadership_viewer', 'hr_sponsor', 'tech_lead'] as const) expect(as([role(r)])).toBe('404'); // AZ-29
    expect(brief(decideCheckin('API-015', principal('hr', { roles: [role('hr_admin')] }), facts('outsider', draft()), NOW))).toBe('403:insufficient');
  });

  it("B-08: a delegate's record is amended by its author or the delegator", () => {
    const byDelegate = record({ authorId: 'delegate', delegatorId: 'manager' });
    expect(brief(decideCheckin('API-018', principal('delegate'), facts('delegate', byDelegate), NOW))).toBe('delegate');
    expect(brief(decideCheckin('API-018', principal('manager'), facts('manager', byDelegate), NOW))).toBe('primary_manager');
    // but the delegator neither edits nor submits it, and its draft is the delegate's alone (AZ-55 a)
    expect(brief(decideCheckin('API-015', principal('manager'), facts('manager', byDelegate), NOW))).toBe('403:not_author');
    expect(brief(decideCheckin('API-017', principal('manager'), facts('manager', byDelegate), NOW))).toBe('403:not_author');
    expect(brief(decideCheckin('API-015', principal('manager'), facts('manager', draft({ authorId: 'delegate', delegatorId: 'manager' })), NOW))).toBe(
      '403:insufficient',
    );
  });

  it('refuses a resource of the wrong kind as a bug, never a decision', () => {
    expect(() => decide(principal('subject'), 'record.read', facts('subject', actionItem()), NOW)).toThrow(AppError);
    expect(() => decide(principal('manager'), 'assignment.start', facts('manager', record()), NOW)).toThrow(/INTERNAL/);
  });
});

describe('the tables agree with the contracts', () => {
  it('maps every check-in endpoint, and nothing else, to an action', () => {
    expect(Object.keys(CHECKIN_ENDPOINT_POLICY).sort()).toEqual(Object.keys(RECORD_ENDPOINTS).sort());
    expect(new Set(Object.values(CHECKIN_ENDPOINT_POLICY).map((e) => e.action))).toEqual(new Set(CHECKIN_ACTIONS));
  });

  it("holds 06 §7.1's ceiling for check-in content, which contracts' CONTENT_CEILING copies", () => {
    expect(new Set(contentCeiling('checkin'))).toEqual(new Set(CONTENT_CEILING.checkinContent));
    expect(new Set(contentCeiling('action_item'))).toEqual(new Set(CONTENT_CEILING.checkinContent));
  });
});
