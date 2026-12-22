// The pilot's one eligibility rule, as a table. Synthetic people only.
import { describe, expect, it } from 'vitest';
import { parseKekaEmployee } from './keka-employee.ts';
import { kekaEmployee } from './keka-fakes.ts';
import { monthsBefore, pilotDepartment, pilotMembership } from './keka-membership.ts';

const TODAY = '2026-12-09';
const SCOPE = new Set(['kd-Tech']);
const person = (over: Record<string, unknown> = {}) => parseKekaEmployee({ ...kekaEmployee('K-1', { department: 'Tech' }), ...over })!;

describe('pilotMembership', () => {
  it.each([
    ['a permanent, full-time joiner from long ago', {}, { member: true }],
    ['exactly three months back', { joiningDate: '2026-09-09T00:00:00' }, { member: true }],
    ['one day short of three months', { joiningDate: '2026-09-10T00:00:00' }, { member: false, reason: 'under3Months' }],
    ['no joining date', { joiningDate: null }, { member: false, reason: 'under3Months' }],
    ['an intern', { workerType: 2 }, { member: false, reason: 'intern' }],
    ['no worker type', { workerType: undefined }, { member: false, reason: 'intern' }],
    ['part time', { timeType: 2 }, { member: false, reason: 'partTime' }],
    ['an intern who is also part time and new', { workerType: 2, timeType: 2, joiningDate: '2026-12-01' }, { member: false, reason: 'intern' }],
    ['another department', { groups: [{ id: 'kd-Sales', title: 'Sales' }] }, { member: false, reason: 'outside' }],
    ['a same-named department under another unit', { groups: [{ id: 'kd-sws-tech', title: 'Tech' }] }, { member: false, reason: 'outside' }],
    ['relieved', { employmentStatus: 1 }, { member: false, reason: 'outside' }],
    ["Keka's probation flag, which decides nothing", { inProbation: true }, { member: true }],
    ['a department the tenant sends as a field', { groups: [], departmentId: 'kd-Tech' }, { member: true }],
    ['a department typed as one among the groups', { groups: [{ id: 'kd-Tech', title: 'Tech', groupType: 'Department' }] }, { member: true }],
  ])('%s', (_name, over, expected) => {
    expect(pilotMembership(person(over), SCOPE, TODAY)).toEqual(expected);
  });

  it('counts calendar months, ending a short month on its last day', () => {
    expect(monthsBefore('2026-12-09', 3)).toBe('2026-09-09');
    expect(monthsBefore('2026-05-31', 3)).toBe('2026-02-28');
    expect(monthsBefore('2028-05-29', 3)).toBe('2028-02-29');
    expect(monthsBefore('2027-02-15', 3)).toBe('2026-11-15');
  });

  it('places a person by Keka id only, never by name', () => {
    const rows = [{ id: 'd1', name: 'Tech', hr_system_id: 'kd-Tech' }, { id: 'd2', name: 'Product', hr_system_id: 'kd-Product' }];
    expect(pilotDepartment(rows, person())).toEqual({ kind: 'found', id: 'd1' });
    expect(pilotDepartment(rows, person({ groups: [{ id: 'kd-sws', title: 'Tech' }] }))).toEqual({ kind: 'none' });
    expect(pilotDepartment(rows, person({ groups: [{ id: 'kd-Tech' }, { id: 'kd-Product' }] }))).toEqual({ kind: 'unreadable' });
  });
});
