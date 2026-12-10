// The dashboard on a database with nothing in it but the bootstrap admin, as production starts: no company unit, no
// department, no goal, no cycle. Every figure is zero or absent, nothing needs anyone, and the admin's first-run list is
// the one thing with something to say. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsHome } from '@pms/contracts/api';
import { addPerson, call, ctxFor, setupWorkspaceDb, type TestPerson } from '../core/testkit.ts';
import { homeEndpoints } from './endpoints.ts';

let admin: TestPerson;
let newcomer: TestPerson;

const home = async (person: TestPerson) => call<WsHome>(homeEndpoints, 'API-330', await ctxFor(person), { query: {} });

beforeAll(async () => {
  await setupWorkspaceDb();
  admin = await addPerson('HR Admin A', { admin: true });
});

describe('an empty workspace', () => {
  it('reads, for the admin who made it, with nothing to attend to and a list of first steps', async () => {
    const h = await home(admin);
    expect(h.isAdmin).toBe(true);
    expect(h.isManager).toBe(false);
    expect(h.attention).toEqual([]);
    expect(h.goals).toMatchObject({ total: 0, averageProgress: null, progressChange: null, trend: [], top: [], previousTotal: 0 });
    expect(h.goals.drafts).toEqual({ total: 0, returned: 0, items: [] });
    expect(h.targets).toMatchObject({ total: 0, behind: 0, averageAchievement: null, achievementChange: null, previousBehind: null, trend: [], top: [] });
    expect(h.oneOnOnes).toMatchObject({ upcoming: [], held: 0, previousHeld: 0, openActions: 0, overdueActions: 0 });
    expect(h.oneOnOnes.heldByMonth.map((m) => m.count)).toEqual([0, 0, 0, 0, 0, 0]); // six months, all empty
    expect(h.cycle).toBeNull();
    expect(h.targets.byMonth.map((m) => m.achievement)).toEqual([null, null, null, null, null, null]);
    expect(h.feedback).toMatchObject({ requested: 0, previousRequested: 0, toGive: 0, received: 0, previousReceived: 0, given: 0, previousGiven: 0 });
    expect(h.review).toBeNull();
    expect(h.team).toBeNull();
    expect(h.setup).toEqual({ people: 1, departments: 0, companyGoals: 0, reviewCycleStarted: false, reviewCycleActive: false, canInvite: false });
    expect(h.checklists.map((c) => c.audience)).toEqual(['everyone', 'admin']);
    expect(h.checklists.flatMap((c) => c.steps).filter((s) => s.done)).toEqual([]);
    expect(h.checklists.find((c) => c.audience === 'admin')?.steps.map((s) => s.id)).toEqual(['add_people', 'departments', 'company_goal', 'review_cycle']);
  });

  it('reads for a person nobody has placed yet: no manager, no team, no set-up', async () => {
    newcomer = await addPerson('Product Member A');
    const h = await home(newcomer);
    expect(h.attention).toEqual([]);
    expect(h.team).toBeNull();
    expect(h.setup).toBeNull();
    expect(h.checklists.map((c) => c.audience)).toEqual(['everyone']);
    expect(h.goals.total).toBe(0);
  });

  it('ticks "add people" once someone else is in', async () => {
    const h = await home(admin);
    expect(h.setup?.people).toBe(2);
    expect(h.checklists.find((c) => c.audience === 'admin')?.steps.find((s) => s.id === 'add_people')?.done).toBe(true);
  });

  it('offers a quarter to pick on its own, the current one', async () => {
    const h = await home(admin);
    expect(h.periods.quarters.at(-1)).toBe(h.periods.current);
  });

  it('answers each window on an empty database', async () => {
    for (const period of ['2026-Q4', '2026-Q3', '2020-Q1']) {
      const h = await call<WsHome>(homeEndpoints, 'API-330', await ctxFor(admin), { query: { period } });
      expect(h.period.key).toBe(period);
      expect(h.goals.total).toBe(0);
    }
  });
});
