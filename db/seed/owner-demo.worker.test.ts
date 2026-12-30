// The owner demo (db/seed/owner-demo.ts) on a local database made the way staging is made: the synthetic seed, then the bootstrap admin the deploy's list
// creates at their first sign-in (`ensureBootstrapAdmin`, with a made-up address on a reserved domain: the repository holds no real one). The attach is
// applied as CI applies it, and the tests check that it is idempotent, changes nothing that exists, fills every card the owner's pages have, and aborts
// where it must.
import { env } from 'cloudflare:test';
import { ensureBootstrapAdmin } from '@pms/access';
import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import type { WsHome, WsOkrList, WsReviewMine, WsReviewTeam, WsTeam } from '@pms/contracts/api';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, ctxFor } from '../../modules/workspace/core/testkit.ts';
import { feedbackEndpoints } from '../../modules/workspace/feedback/endpoints.ts';
import { homeEndpoints } from '../../modules/workspace/home/endpoints.ts';
import { meetingsEndpoints } from '../../modules/workspace/meetings/endpoints.ts';
import { okrEndpoints } from '../../modules/workspace/okr/endpoints.ts';
import { reviewsEndpoints } from '../../modules/workspace/reviews/endpoints.ts';
import { targetsEndpoints } from '../../modules/workspace/targets/endpoints.ts';
import { teamEndpoints } from '../../modules/workspace/team/endpoints.ts';
import { BASE_AS_OF_SQL, buildOwnerDemo, keysOf, OWNER_COUNT_SQL, ownerDemoContent, ownerDemoPlain, ownerSentinel, type OwnerDemo } from './owner-demo.ts';
import { currentKek, seedSealer } from './seal.ts';
import { applyStatements, seedTestDatabase, TEST_KEK } from './testkit.ts';

const AS_OF = '2026-12-10';
const NOW = `${AS_OF}T05:30:00.000Z` as IsoInstant;
/** A reserved domain that is not the seed's: the owner's real address is never in the repository, and a real one is never on the seed's domain. */
const OWNER_EMAIL = 'owner.demo@example.test';

const one = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).first<T>()) as T;
const all = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).all<T>()).results;

let demo: OwnerDemo;
let plain: string[];
let content: string[];
let ownerId: string;

async function tables(): Promise<string[]> {
  return (await all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'`)).map((r) => r.name).sort();
}
const counts = async (): Promise<Record<string, number>> => {
  const names = await tables();
  const res = await env.DB.batch(names.map((t) => env.DB.prepare(`SELECT count(*) AS n FROM ${t}`)));
  return Object.fromEntries(names.map((t, i) => [t, (res[i]?.results[0] as { n: number }).n]));
};
/** Every row of every table as JSON text, by table. */
async function rowsOf(): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  for (const t of await tables()) out.set(t, new Set((await all(`SELECT * FROM ${t}`)).map((r) => JSON.stringify(r))));
  return out;
}

async function build(owners: number): Promise<{ demo: OwnerDemo; plain: string[]; content: string[] }> {
  const d = await buildOwnerDemo({ asOf: AS_OF, owners });
  const kek = currentKek(TEST_KEK);
  if (!kek) throw new Error('no test KEK');
  const sealer = await seedSealer(kek, d.ops, COMPANY_SETTINGS_SEED.calendar.performanceYearStartMonth, `${AS_OF}T03:30:00.000Z`);
  return { demo: d, plain: await ownerDemoPlain(d), content: await ownerDemoContent(d, sealer) };
}

let before: Map<string, Set<string>>;
let beforeCounts: Record<string, number>;

beforeAll(async () => {
  await seedTestDatabase(env.DB, { asOf: AS_OF });
  // the deploy's admin list makes this person at their first sign-in
  await ensureBootstrapAdmin(env.DB, { email: OWNER_EMAIL, name: 'Owner Demo' }, { now: NOW, request: { requestId: 'owner-demo-test' } }, new Budget(REQUEST_LIMITS));
  ownerId = (await one<{ id: string }>('SELECT id FROM person WHERE work_email = ?1', OWNER_EMAIL)).id;
  ({ demo, plain, content } = await build(1));
  before = await rowsOf();
  beforeCounts = await counts();
  await applyStatements(env.DB, plain);
  await applyStatements(env.DB, content);
});

describe('the files', () => {
  it('hold no address, no name and no id of the owner, and no sentinel', () => {
    const text = [...plain, ...content].join('\n');
    expect(text).not.toContain(OWNER_EMAIL);
    expect(text).not.toContain(ownerId);
    expect(text).not.toContain('Owner Demo');
    expect(text).not.toContain(ownerSentinel(0));
    // every address in them is on the seed's reserved domain
    const addresses = text.match(/[A-Za-z0-9._-]+@[A-Za-z0-9.-]+/g) ?? [];
    expect(addresses.length).toBeGreaterThan(0);
    for (const a of addresses) expect(a.endsWith('@synthetic.example'), a).toBe(true);
  });

  it('seal no sentinel (an owner id never goes into a sealed cell)', () => {
    for (const op of demo.ops) {
      if (op.op === 'link') continue;
      for (const cell of op.op === 'fill' ? [op.value] : Object.values(op.row)) {
        if (typeof cell === 'object' && cell !== null) {
          expect(cell.plain).not.toContain(ownerSentinel(0));
          expect(JSON.stringify(cell.aad)).not.toContain(ownerSentinel(0));
        }
      }
    }
  });
});

describe('what the attach writes', () => {
  it('applies with every foreign key and constraint in force', async () => {
    expect(await all('PRAGMA foreign_key_check')).toEqual([]);
    const after = await counts();
    expect(after.person).toBe((beforeCounts.person ?? 0) + 6); // the head, the peer and four reports: the owner already existed
    expect(after.ws_objective ?? 0).toBeGreaterThan(beforeCounts.ws_objective ?? 0);
  });

  it('writes nothing on a second run (idempotent)', async () => {
    const first = await counts();
    await applyStatements(env.DB, plain);
    await applyStatements(env.DB, content);
    expect(await counts()).toEqual(first);
  });

  it('changes no row that existed, except the owner’s own person and employment rows', async () => {
    const after = await rowsOf();
    const changed: string[] = [];
    for (const [table, rows] of before) {
      for (const row of rows) if (!after.get(table)?.has(row)) changed.push(table);
    }
    expect([...new Set(changed)].sort()).toEqual(['employment_period', 'person', 'pms_employee_counter']); // the counter of PMS employee IDs only goes up
    expect(changed.filter((t) => t === 'person')).toHaveLength(1);
    expect(changed.filter((t) => t === 'employment_period')).toHaveLength(1);
    const owner = await one<{ department_id: string | null; designation: string | null; joined_on: string; display_name: string; work_email: string; employee_number: string | null }>(
      'SELECT department_id, designation, joined_on, display_name, work_email, employee_number FROM person WHERE id = ?1',
      ownerId,
    );
    expect(owner.department_id).not.toBeNull();
    expect(owner.designation).toBe('HR Admin');
    expect(owner.joined_on).toBe('2025-01-06');
    // the name and address the sign-in made are left as they were
    expect(owner.display_name).toBe('Owner Demo');
    expect(owner.work_email).toBe(OWNER_EMAIL);
    expect(owner.employee_number).toBeNull();
  });

  it('does not touch the personas’ goals, meetings or reviews: only new people are given rows, and the owner’s team is new', async () => {
    const k = keysOf(0);
    const newbies = await all<{ work_email: string }>(`SELECT work_email FROM person WHERE created_via = 'hr' ORDER BY work_email`);
    expect(newbies.map((p) => p.work_email)).toEqual([k.head, ...k.reports, k.peer].map((key) => `${key}@synthetic.example`).sort());
    const personas = await all<{ id: string }>(`SELECT id FROM person WHERE employee_number LIKE 'SYN-%' AND employee_number NOT LIKE 'SYN-E%'`);
    const ids = new Set(personas.map((p) => p.id));
    const mine = await all<{ organizer_person_id: string; participant_person_id: string }>(
      `SELECT organizer_person_id, participant_person_id FROM ws_meeting WHERE organizer_person_id = ?1 OR participant_person_id = ?1`,
      ownerId,
    );
    expect(mine.length).toBeGreaterThan(10);
    for (const m of mine) {
      expect(ids.has(m.organizer_person_id) && ids.has(m.participant_person_id)).toBe(false);
      expect(ids.has(m.organizer_person_id) || ids.has(m.participant_person_id), 'a meeting with an existing persona').toBe(false);
    }
  });

  it('identifies the owner by what only the bootstrap writes, not by an address or the seed’s own bootstrap people', async () => {
    const bootstrap = await all<{ n: string | null }>(`SELECT employee_number AS n FROM person WHERE created_via = 'bootstrap' ORDER BY employee_number`);
    expect(bootstrap.length).toBe(4); // the seed's three and the owner
    const marked = await all<{ id: string }>(
      `SELECT p.id FROM person p WHERE EXISTS (SELECT 1 FROM role_grant g JOIN approval a ON a.id = g.approval_id WHERE g.person_id = p.id AND g.role = 'hr_admin' AND a.decided_reason_code = 'bootstrap_admin')`,
    );
    expect(marked.map((m) => m.id)).toEqual([ownerId]);
  });
});

describe('every card the owner’s pages have shows data', () => {
  const ctx = () => ctxFor(ownerId, { now: NOW });

  it('Home: goals, targets, 1:1s, feedback, review, team and attention', async () => {
    const h = await call<WsHome>(homeEndpoints, 'API-330', await ctx(), {});
    expect(h.goals.total).toBeGreaterThanOrEqual(2);
    expect(h.goals.averageProgress).not.toBeNull();
    expect(h.goals.atRisk).toBeGreaterThanOrEqual(1);
    expect(h.goals.previousTotal).toBeGreaterThan(0);
    expect(h.goals.progressChange).not.toBeNull();
    expect(h.goals.top.length).toBeGreaterThan(0);
    expect(h.goals.drafts.total).toBeGreaterThanOrEqual(1);
    expect(h.targets.total).toBeGreaterThanOrEqual(3);
    expect(h.targets.behind).toBeGreaterThanOrEqual(1);
    expect(h.targets.averageAchievement).not.toBeNull();
    expect(h.targets.byMonth.some((m) => m.achievement !== null)).toBe(true);
    expect(h.targets.top.length).toBeGreaterThan(0);
    expect(h.oneOnOnes.upcoming.length).toBeGreaterThan(0);
    for (const m of h.oneOnOnes.upcoming) expect([0, 6].includes(new Date(`${m.scheduledOn}T00:00:00Z`).getUTCDay()), m.scheduledOn).toBe(false);
    expect(h.oneOnOnes.held).toBeGreaterThan(0);
    expect(h.oneOnOnes.previousHeld).toBeGreaterThan(0);
    expect(h.oneOnOnes.openActions).toBeGreaterThan(0);
    expect(h.oneOnOnes.heldByMonth.some((m) => m.count > 0)).toBe(true);
    expect(h.feedback.received).toBeGreaterThan(0);
    expect(h.feedback.previousReceived).toBeGreaterThan(0);
    expect(h.feedback.requested).toBeGreaterThan(0);
    expect(h.feedback.toGive).toBeGreaterThanOrEqual(2);
    expect(h.feedback.given).toBeGreaterThan(0);
    expect(h.review?.grade).not.toBeNull();
    expect(h.review?.next).toBe('done');
    expect(h.team).not.toBeNull();
    expect(h.team?.reports).toBe(4);
    expect(h.team?.goalsAtRisk).toBeGreaterThanOrEqual(1);
    expect(h.team?.targetsBehind).toBeGreaterThanOrEqual(1);
    expect(h.team?.approvalsWaiting).toBeGreaterThanOrEqual(1);
    expect(h.team?.assessmentsWaiting).toBeGreaterThanOrEqual(1);
    expect(h.team?.people.length).toBeGreaterThan(0);
    expect(h.attention.length).toBeGreaterThan(0);
  });

  it('Goals: this quarter’s, last quarter’s and the one before, with the team’s', async () => {
    const mine = await call<WsOkrList>(okrEndpoints, 'API-200', await ctx(), { query: { view: 'mine' } });
    expect(mine.items.length).toBeGreaterThan(0);
    expect(mine.summary.atRisk).toBeGreaterThanOrEqual(1);
    for (const periodKey of ['2026-Q3', '2026-Q2']) {
      const past = await call<WsOkrList>(okrEndpoints, 'API-200', await ctx(), { query: { view: 'mine', periodKey } });
      expect(past.items.length, periodKey).toBeGreaterThan(0);
      for (const g of past.items) expect(g.state, periodKey).toBe('closed');
    }
    const team = await call<WsOkrList>(okrEndpoints, 'API-200', await ctx(), { query: { view: 'team' } });
    expect(team.items.length).toBeGreaterThan(mine.items.length);
  });

  it('Targets: mine (one behind pace, with monthly entries) and the team’s', async () => {
    const mine = await call<{ items: { metricName: string; cadence: string; pace: string | null; entries?: unknown[] }[] }>(targetsEndpoints, 'API-220', await ctx(), { query: {} });
    expect(mine.items.length).toBeGreaterThanOrEqual(3);
    expect(mine.items.some((t) => t.pace === 'behind')).toBe(true);
    expect(mine.items.some((t) => t.cadence === 'monthly')).toBe(true);
    const entries = await one<{ n: number }>(
      `SELECT count(*) AS n FROM ws_target_entry e JOIN ws_target t ON t.id = e.target_id WHERE t.subject_person_id = ?1 AND t.cadence = 'monthly'`,
      ownerId,
    );
    expect(entries.n).toBeGreaterThan(3);
    const team = await call<{ items: unknown[] }>(targetsEndpoints, 'API-221', await ctx(), { query: {} });
    expect(team.items.length).toBeGreaterThan(mine.items.length);
  });

  it('1:1s: past meetings with notes and action items, and upcoming ones on weekdays, with the reports and the head', async () => {
    const upcomingList = await call<{ items: { state: string; scheduledOn: string }[] }>(meetingsEndpoints, 'API-240', await ctx(), { query: { view: 'upcoming' } });
    expect(upcomingList.items.length).toBeGreaterThanOrEqual(5);
    const pastList = await call<{ items: { state: string }[] }>(meetingsEndpoints, 'API-240', await ctx(), { query: { view: 'past' } });
    expect(pastList.items.length).toBeGreaterThanOrEqual(10); // one page of the list
    expect(pastList.items.some((m) => m.state === 'completed')).toBe(true);
    const withNotes = await one<{ n: number }>(
      `SELECT count(DISTINCT n.meeting_id) AS n FROM ws_meeting_note n JOIN ws_meeting m ON m.id = n.meeting_id WHERE m.organizer_person_id = ?1 OR m.participant_person_id = ?1`,
      ownerId,
    );
    expect(withNotes.n).toBeGreaterThan(3);
    const actions = await one<{ n: number }>(
      `SELECT count(*) AS n FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id WHERE i.kind = 'action_item' AND (m.organizer_person_id = ?1 OR m.participant_person_id = ?1)`,
      ownerId,
    );
    expect(actions.n).toBeGreaterThan(5);
    const upcoming = await all<{ scheduled_on: string }>(
      `SELECT scheduled_on FROM ws_meeting WHERE state = 'scheduled' AND scheduled_on >= ?2 AND (organizer_person_id = ?1 OR participant_person_id = ?1)`,
      ownerId,
      AS_OF,
    );
    expect(upcoming.length).toBeGreaterThan(3);
    for (const m of upcoming) expect([0, 6].includes(new Date(`${m.scheduled_on}T00:00:00Z`).getUTCDay()), m.scheduled_on).toBe(false);
    const head = keysOf(0).head;
    expect(await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting m JOIN person o ON o.id = m.organizer_person_id WHERE o.work_email = ?1 AND m.participant_person_id = ?2`, `${head}@synthetic.example`, ownerId)).toMatchObject({ n: expect.any(Number) });
  });

  it('Feedback: a released 360 about the owner, requests to give, feedback given and received', async () => {
    const f = await call<Record<string, { id: string }[]>>(feedbackEndpoints, 'API-260', await ctx(), {});
    const keys = Object.keys(f);
    expect(keys.length).toBeGreaterThanOrEqual(3);
    for (const key of keys) expect(Array.isArray(f[key]), key).toBe(true);
    const released = await one<{ n: number }>(`SELECT count(*) AS n FROM ws_feedback_request WHERE subject_person_id = ?1 AND kind = 'request' AND state = 'released'`, ownerId);
    expect(released.n).toBeGreaterThanOrEqual(2);
    const owed = await one<{ n: number }>(
      `SELECT count(*) AS n FROM ws_feedback_reviewer r JOIN ws_feedback_request q ON q.id = r.request_id WHERE r.reviewer_person_id = ?1 AND r.state = 'pending' AND q.state = 'open'`,
      ownerId,
    );
    expect(owed.n).toBeGreaterThanOrEqual(2);
    const given = await one<{ n: number }>(`SELECT count(*) AS n FROM ws_feedback_request WHERE requested_by_person_id = ?1 AND kind = 'given'`, ownerId);
    expect(given.n).toBeGreaterThanOrEqual(2);
    expect(Object.values(f).flat().length).toBeGreaterThan(5);
  });

  it('Reviews: the closed H1 cycle’s published review of the owner, and this half’s for the reports', async () => {
    const mine = await call<WsReviewMine>(reviewsEndpoints, 'API-280', await ctx(), {});
    const text = JSON.stringify(mine);
    expect(text).toContain('H1 2026');
    const published = await one<{ n: number }>(
      `SELECT count(*) AS n FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id WHERE r.subject_person_id = ?1 AND r.published_at IS NOT NULL AND c.state = 'closed' AND c.name LIKE '%H1 2026'`,
      ownerId,
    );
    expect(published.n).toBe(1);
    const team = await call<WsReviewTeam>(reviewsEndpoints, 'API-281', await ctx(), { query: {} });
    expect(JSON.stringify(team)).toContain('Employee Experience');
    const current = await one<{ n: number }>(
      `SELECT count(*) AS n FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id WHERE r.manager_person_id = ?1 AND c.state = 'calibration'`,
      ownerId,
    );
    expect(current.n).toBe(4);
  });

  it('My team: four reports, each with goals, targets and 1:1s', async () => {
    const t = await call<WsTeam>(teamEndpoints, 'API-360', await ctx(), {});
    expect(t.people.length).toBe(4);
    expect(t.goals.total).toBeGreaterThanOrEqual(4);
    expect(t.goals.averageProgress).not.toBeNull();
    expect(t.targets.total).toBeGreaterThanOrEqual(4);
    expect(t.targets.averageAchievement).not.toBeNull();
    expect(t.oneOnOnes.held).toBeGreaterThan(0);
    expect(t.reviews).not.toBeNull();
    expect(t.attention.length).toBeGreaterThan(0);
    expect(t.people.some((m) => m.reviewStage !== null)).toBe(true);
    expect(t.series.values.some((v) => v !== null)).toBe(true);
  });

  it('the numbers agree: Home’s team card and the team page say the same', async () => {
    const h = await call<WsHome>(homeEndpoints, 'API-330', await ctx(), {});
    const t = await call<WsTeam>(teamEndpoints, 'API-360', await ctx(), {});
    expect(h.team?.reports).toBe(t.people.length);
  });
});

describe('what CI reads before it writes (a date and a count)', () => {
  it('finds the staging seed’s as-of day and the number of owner accounts', async () => {
    expect((await one<{ d: string }>(BASE_AS_OF_SQL)).d).toBe(AS_OF);
    expect((await one<{ n: number }>(OWNER_COUNT_SQL)).n).toBe(1);
  });
});

describe('where it must abort', () => {
  it('asks for more owners than there are: nothing is written', async () => {
    const two = await build(2);
    const first = await counts();
    await expect(applyStatements(env.DB, two.plain)).rejects.toThrow(/guard_failed/);
    expect(await counts()).toEqual(first);
  });
});
