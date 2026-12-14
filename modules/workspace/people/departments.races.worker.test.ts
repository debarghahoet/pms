// Departments under requests at the same moment: two admins cannot both take one name or close a loop of parents. Each
// rule is tested by the write itself, in its own transaction; the refusals keep the answers the endpoints always gave.
// Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsPeopleDepartmentWritten } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg, withRivalBeforeWrite } from '../core/testkit.ts';
import { peopleEndpointsWith } from './endpoints.ts';

let org: TestOrg;
const table = peopleEndpointsWith({ mailer: () => null });

beforeAll(async () => {
  org = await createTestOrg();
});

const add = async (name: string, parentId?: string): Promise<string> =>
  (await call<WsPeopleDepartmentWritten>(table, 'API-311', await org.ctx(org.admin), { body: { name, ...(parentId === undefined ? {} : { parentId }) } })).department.id;

describe('two departments added at the same moment', () => {
  it('cannot share a name, whatever the capitals', async () => {
    const outcomes = await Promise.allSettled([add('Design Studio'), add('design studio')]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected')?.reason).toMatchObject({
      code: 'CONFLICT_DUPLICATE',
      details: { refusal: 'department_name_taken' },
    });
    expect(await rows(`SELECT id FROM org_unit WHERE kind = 'department' AND lower(name) = 'design studio'`)).toHaveLength(1);
    // the loser left no event: one for the department that landed
    expect(await rows(`SELECT event_id FROM audit_event WHERE resource_type = 'org_unit'`)).toHaveLength(1);
  });
});

describe('a rename and a new department at the same moment', () => {
  it('cannot share a name', async () => {
    const second = await add('Research');
    const rename = withRivalBeforeWrite(await org.ctx(org.admin), () => add('Platform'));
    await expect(call(table, 'API-312', rename, { params: { id: second }, body: { name: 'platform' } })).rejects.toMatchObject({
      code: 'CONFLICT_DUPLICATE',
      details: { refusal: 'department_name_taken' },
    });
    expect(await rows<{ name: string }>(`SELECT name FROM org_unit WHERE id = ?1`, second)).toEqual([{ name: 'Research' }]);
  });
});

describe('two moves at the same moment', () => {
  it('cannot close a loop of parents', async () => {
    const x = await add('Unit X');
    const y = await add('Unit Y');
    // X is moved under Y, and Y under X lands after X's move has checked and before it writes
    const moveX = withRivalBeforeWrite(await org.ctx(org.admin), async () => call(table, 'API-312', await org.ctx(org.admin), { params: { id: y }, body: { parentId: x } }));
    await expect(call(table, 'API-312', moveX, { params: { id: x }, body: { parentId: y } })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { refusal: 'parent_cycle' },
    });
    const parents = await rows<{ id: string; parent_id: string }>(`SELECT id, parent_id FROM org_unit WHERE id IN (?1, ?2)`, x, y);
    expect(parents.find((p) => p.id === y)?.parent_id).toBe(x);
    expect(parents.find((p) => p.id === x)?.parent_id).not.toBe(y);
  });
});
