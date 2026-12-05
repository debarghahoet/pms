// The policy adapter's branches, one row each (06 §12.1, §12.2; AZ-34, AZ-55 a, AZ-65): the worker tests reach only
// the author, the subject, the department head, an HR admin and an unrelated peer on the seed.
import { describe, expect, it } from 'vitest';
import type { IsoDate } from '@pms/platform/time';
import { assertMayWrite, readAccess, type RecordFacts, type Relations, startBasis } from './authorize.ts';

const d = (s: string) => s as IsoDate;
const none: Relations = {
  self: false,
  primaryManager: false,
  skipLevel: false,
  departmentHead: false,
  delegation: null,
  subjectJoinedOn: d('2024-01-01'),
  subjectDepartmentId: 'dept-1',
  roles: [],
};
const submitted: RecordFacts = {
  state: 'submitted',
  subjectPersonId: 'subject',
  authorPersonId: 'manager',
  programmeId: 'programme-1',
  recordOn: d('2026-11-20'),
  delegatorPersonId: null,
};
const delegation = (coversFrom: string) => ({ id: 'grant-1', delegatorPersonId: 'manager', coversFrom: d(coversFrom) });
const TECH = ['self', 'primary_manager', 'delegate', 'department_head'] as const; // tech-growth-checkins (D56)

describe('readAccess', () => {
  it.each([
    ['a discarded draft, even to its author', { ...submitted, state: 'discarded', authorPersonId: 'me' }, none, null],
    ['a draft to its author', { ...submitted, state: 'draft', authorPersonId: 'me' }, none, { view: 'full', basis: 'author' }],
    ["a delegate's draft to the primary manager", { ...submitted, state: 'draft', authorPersonId: 'delegate' }, { ...none, primaryManager: true }, { view: 'metadata', basis: 'primary_manager' }],
    ['a draft to its subject', { ...submitted, state: 'draft' }, { ...none, self: true }, { view: 'metadata', basis: 'self' }],
    ['a check-in to its subject', submitted, { ...none, self: true }, { view: 'full', basis: 'self' }],
    ['a check-in to the primary manager', submitted, { ...none, primaryManager: true }, { view: 'full', basis: 'primary_manager' }],
    ['to a delegate, from covers_from', submitted, { ...none, delegation: delegation('2026-11-20') }, { view: 'full', basis: 'delegate', delegationId: 'grant-1' }],
    ['to a delegate, before covers_from', submitted, { ...none, delegation: delegation('2026-11-21') }, { view: 'metadata', basis: 'delegate', delegationId: 'grant-1' }],
    ['to the department head the programme lists', submitted, { ...none, departmentHead: true }, { view: 'full', basis: 'department_head' }],
    ['to a skip-level the programme leaves out', submitted, { ...none, skipLevel: true }, { view: 'metadata', basis: 'skip_level' }],
    ['to the manager, from an earlier employment (AZ-34)', submitted, { ...none, primaryManager: true, subjectJoinedOn: d('2026-11-21') }, null],
    ['to the subject, from an earlier employment (D23)', submitted, { ...none, self: true, subjectJoinedOn: d('2026-11-21') }, null],
    ['to an HR admin, from an earlier employment', submitted, { ...none, roles: [{ role: 'hr_admin', scopeKind: 'global', scope: [] }], subjectJoinedOn: d('2026-11-21') }, { view: 'metadata', basis: 'hr_admin' }],
    ['to the department head, on the joining date', submitted, { ...none, departmentHead: true, subjectJoinedOn: d('2026-11-20') }, { view: 'full', basis: 'department_head' }],
    ['to an HR admin', submitted, { ...none, roles: [{ role: 'hr_admin', scopeKind: 'global', scope: [] }] }, { view: 'metadata', basis: 'hr_admin' }],
    ['to an HRBP for the department', submitted, { ...none, roles: [{ role: 'hrbp', scopeKind: 'departments', scope: ['dept-1'] }] }, { view: 'metadata', basis: 'hrbp' }],
    ['to an HRBP for another department', submitted, { ...none, roles: [{ role: 'hrbp', scopeKind: 'departments', scope: ['dept-2'] }] }, null],
    ["to the programme's owner", submitted, { ...none, roles: [{ role: 'programme_owner', scopeKind: 'programme', scope: ['programme-1'] }] }, { view: 'metadata', basis: 'programme_owner' }],
    ["to another programme's owner", submitted, { ...none, roles: [{ role: 'programme_owner', scopeKind: 'programme', scope: ['programme-2'] }] }, null],
    ['to a system admin with no relationship', submitted, { ...none, roles: [{ role: 'system_admin', scopeKind: 'global', scope: [] }] }, null],
  ] as const)('%s', (_, r, rel, expected) => {
    expect(readAccess('me', r as RecordFacts, rel as Relations, TECH)).toEqual(expected);
  });

  it("gives the skip-level content where the programme lists them (06 §7.1's ceiling)", () => {
    expect(readAccess('me', submitted, { ...none, skipLevel: true })).toEqual({ view: 'full', basis: 'skip_level' });
  });
});

describe('assertMayWrite', () => {
  const amendedByDelegate: RecordFacts = { ...submitted, authorPersonId: 'delegate', delegatorPersonId: 'manager' };
  it.each([
    ['the subject acknowledges', 'record.acknowledge', 'subject', submitted],
    ['the author amends', 'record.amend', 'manager', submitted],
    ['the delegator amends what their delegate wrote (B-08)', 'record.amend', 'manager', amendedByDelegate],
    ['the author submits', 'record.submit', 'manager', submitted],
  ] as const)('allows: %s', (_, action, me, r) => {
    expect(() => assertMayWrite(action, me, r, true)).not.toThrow();
  });

  it.each([
    ['the author acknowledges', 'record.acknowledge', 'manager', submitted, true, 'FORBIDDEN'],
    ['the subject amends', 'record.amend', 'subject', submitted, true, 'FORBIDDEN'],
    ['the delegator submits their delegate’s draft', 'record.submit', 'manager', amendedByDelegate, true, 'FORBIDDEN'],
    ['a stranger amends', 'record.amend', 'stranger', submitted, false, 'NOT_FOUND'],
  ] as const)('refuses: %s', (_, action, me, r, readable, code) => {
    expect(() => assertMayWrite(action, me, r, readable)).toThrow(expect.objectContaining({ code }));
  });
});

describe('startBasis', () => {
  it('lets the accountable reviewer start, or their delegate, and no one else', () => {
    expect(startBasis('me', 'me', none)).toEqual({ basis: 'primary_manager', delegation: null });
    expect(startBasis('me', 'manager', { ...none, delegation: delegation('2026-11-01') })).toEqual({ basis: 'delegate', delegation: delegation('2026-11-01') });
    expect(startBasis('me', 'another-manager', { ...none, delegation: delegation('2026-11-01') })).toBeNull(); // not their delegate
    expect(startBasis('me', 'manager', { ...none, departmentHead: true })).toBeNull();
  });
});
