// The PMS employee ID and the company code as the people admin meets them: given to every person however they are added, shown and
// searched on the admin's side only, the company code unique and editable, the PMS id never. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsPeopleAdded, WsPeopleAdminDetail, WsPeopleRoster, WsPeopleWritten } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg } from '../core/testkit.ts';
import { peopleEndpointsWith } from './endpoints.ts';

let org: TestOrg;
const people = peopleEndpointsWith({ mailer: () => null });

beforeAll(async () => {
  org = await createTestOrg();
});

const run = async <T>(id: string, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown }): Promise<T> => call<T>(people, id, await org.ctx(org.admin), input);
const add = (label: string, extra: Record<string, unknown> = {}) => run<WsPeopleAdded>('API-305', { body: { workEmail: `${label}@synthetic.example`, displayName: label, ...extra } });
const admin = (id: string) => run<WsPeopleAdminDetail>('API-304', { params: { id } }).then((d) => d.person);
const found = async (q: string) => (await run<WsPeopleRoster>('API-302', { query: { q } })).items.map((p) => p.id);
const update = (id: string, body: unknown) => run<WsPeopleWritten>('API-306', { params: { id }, body });

describe('the PMS employee ID and the company code', () => {
  it('gives everyone made through the bootstrap and the add form a different PMS id', async () => {
    const all = await rows<{ pms_employee_id: string | null }>('SELECT pms_employee_id FROM person');
    expect(all.length).toBeGreaterThan(1);
    expect(all.every((r) => /^PMS-\d{5}$/.test(r.pms_employee_id ?? ''))).toBe(true);
    expect(new Set(all.map((r) => r.pms_employee_id)).size).toBe(all.length);
  });

  it('keeps a company code given by hand, shows both ids to an admin and finds the person by either', async () => {
    const { personId } = await add('code.holder', { companyCode: '  SYN-700  ' });
    const person = await admin(personId);
    expect(person.companyCode).toBe('SYN-700');
    expect(person.pmsEmployeeId).toMatch(/^PMS-\d{5}$/);
    expect(await found('SYN-70')).toEqual([personId]);
    expect(await found(person.pmsEmployeeId)).toEqual([personId]);
    const without = await admin((await add('code.none')).personId);
    expect(without.companyCode).toBeNull();
  });

  it('refuses a code someone has, and a PMS id from the client', async () => {
    await expect(add('code.again', { companyCode: 'SYN-700' })).rejects.toMatchObject({ code: 'CONFLICT_DUPLICATE', details: { refusal: 'company_code_in_use', fields: ['companyCode'] } });
    expect(await rows(`SELECT id FROM person WHERE work_email = 'code.again@synthetic.example'`)).toEqual([]);
    await expect(add('code.typed', { pmsEmployeeId: 'PMS-12345' })).rejects.toBeTruthy();
    await expect(add('code.long', { companyCode: 'X'.repeat(41) })).rejects.toBeTruthy();
    const { personId } = await add('code.other');
    await expect(update(personId, { pmsEmployeeId: 'PMS-12345' })).rejects.toBeTruthy();
    await expect(update(personId, { companyCode: 'SYN-700' })).rejects.toMatchObject({ details: { refusal: 'company_code_in_use' } });
  });

  it('refuses a company code a staging persona signs in by, on the add form and in Edit details', async () => {
    const no = { code: 'VALIDATION_FAILED', details: { refusal: 'company_code_reserved', fields: ['companyCode'] } };
    for (const [i, companyCode] of ['SYN-T107', ' syn-h002 ', 'MAPPED-marketing_member'].entries()) {
      await expect(add(`code.persona${i}`, { companyCode })).rejects.toMatchObject(no);
    }
    const { personId } = await add('code.persona.edit');
    await expect(update(personId, { companyCode: 'SYN-T107' })).rejects.toMatchObject(no);
    expect(await rows(`SELECT id FROM person WHERE employee_number LIKE 'SYN-T%' OR employee_number LIKE 'MAPPED-%'`)).toEqual([]);
  });

  it('changes and clears a company code, leaving the PMS id', async () => {
    const { personId } = await add('code.changes', { companyCode: 'SYN-701' });
    const before = (await admin(personId)).pmsEmployeeId;
    expect((await update(personId, { companyCode: 'SYN-702' })).person).toMatchObject({ companyCode: 'SYN-702', pmsEmployeeId: before });
    expect((await update(personId, { companyCode: null })).person).toMatchObject({ companyCode: null, pmsEmployeeId: before });
  });
});
