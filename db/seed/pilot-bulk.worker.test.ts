// The pilot's fuller demo (pilot-bulk.ts) on a migrated local D1, applied after the base seed and the curated layer as CI applies them:
// every active member of the three teams has KPIs, made and rated by their direct manager, nobody of the curated layer gets a row, the
// curated inbox stays true, nothing is dated in the future, and a second run writes nothing.
import { env } from 'cloudflare:test';
import { periodOf } from '../../packages/contracts/api/pilot-periods.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Seed } from './build.ts';
import { ist, parseIsoDate } from './time.ts';
import { KPI_PLANS, SELF_FEEDBACK_PLANS } from './pilot.ts';
import { bulkPeople, writePilotBulk } from './pilot-bulk.ts';
import { pilotBulkStatements, pilotStatements } from './pilot-sql.ts';
import { currentKek } from './seal.ts';
import { applyStatements, seedTestDatabase, TEST_KEK } from './testkit.ts';

let seed: Seed;
let bulk: string[];
const rows = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).all<T>()).results;
const MANAGER = `(SELECT rl.manager_person_id FROM reporting_line rl WHERE rl.person_id = k.person_id AND rl.kind = 'primary' AND rl.valid_to IS NULL)`;

beforeAll(async () => {
  seed = await seedTestDatabase(env.DB);
  const kek = currentKek(TEST_KEK);
  if (!kek) throw new Error('no test KEK');
  await applyStatements(env.DB, await pilotStatements(seed, kek));
  bulk = await pilotBulkStatements(seed, kek);
  await applyStatements(env.DB, bulk);
});

describe('the fuller demo', () => {
  it('gives every person it is for KPIs from their manager, and most of them one of their own', async () => {
    const people = bulkPeople(seed.org);
    expect(people.length).toBeGreaterThan(50);
    const byPerson = await rows<{ person_id: string; assigned: number; own: number }>(
      `SELECT person_id, sum(origin = 'assigned') AS assigned, sum(origin = 'own') AS own FROM pilot_kpi GROUP BY person_id`,
    );
    const map = new Map(byPerson.map((r) => [r.person_id, r]));
    for (const p of people) expect(map.get(seed.org.id(p.key))?.assigned ?? 0, p.key).toBeGreaterThanOrEqual(2);
    expect(people.filter((p) => (map.get(seed.org.id(p.key))?.own ?? 0) > 0).length).toBeGreaterThan(people.length / 2);
    for (const team of ['tech', 'product', 'marketing']) expect(people.some((p) => p.team === team), team).toBe(true);
  });

  it('leaves the curated layer as it was: none of its people gets a row here', () => {
    const curated = new Set([...KPI_PLANS.map((p) => p.person), ...SELF_FEEDBACK_PLANS.map((p) => p.person)].map((k) => seed.org.id(k)));
    const { ops } = writePilotBulk(seed.org);
    for (const op of ops) {
      const person = (op as { row?: Record<string, unknown> }).row?.person_id;
      if (typeof person === 'string') expect(curated.has(person), person).toBe(false);
    }
  });

  it('makes and rates every KPI by the direct manager (assigned) or the person (own), and replies to self feedback as the manager', async () => {
    for (const k of await rows<{ person_id: string; created_by: string; origin: string; manager: string }>(`SELECT k.person_id, k.created_by, k.origin, ${MANAGER} AS manager FROM pilot_kpi k`))
      expect(k.created_by, JSON.stringify(k)).toBe(k.origin === 'own' ? k.person_id : k.manager);
    for (const r of await rows<{ rated_by: string; manager: string }>(`SELECT r.rated_by, ${MANAGER} AS manager FROM pilot_kpi_rating r JOIN pilot_kpi k ON k.id = r.kpi_id`))
      expect(r.rated_by).toBe(r.manager);
    for (const s of await rows<{ replied_by: string | null; requested_by: string | null; manager: string }>(
      `SELECT k.replied_by, k.requested_by, ${MANAGER} AS manager FROM pilot_self_feedback k WHERE k.replied_by IS NOT NULL OR k.requested_by IS NOT NULL`,
    )) {
      if (s.replied_by !== null) expect(s.replied_by).toBe(s.manager);
      if (s.requested_by !== null) expect(s.requested_by).toBe(s.manager);
    }
  });

  it('rates only periods of the KPI’s own kind that have started, dates each note in its own month, and dates nothing after yesterday', async () => {
    const today = seed.org.asOf;
    const latest = ist(today - 1, 23, 59);
    const mine = new Set(bulkPeople(seed.org).map((p) => seed.org.id(p.key)));
    const ratings = await rows<{ person_id: string; period: string; period_id: string; rated_at: string }>(
      'SELECT k.person_id, k.period, r.period_id, r.rated_at FROM pilot_kpi_rating r JOIN pilot_kpi k ON k.id = r.kpi_id',
    );
    expect(ratings.filter((r) => mine.has(r.person_id)).length).toBeGreaterThan(100);
    for (const r of ratings.filter((x) => mine.has(x.person_id))) {
      const parts = periodOf(r.period_id);
      expect(parts?.kind, r.period_id).toBe(r.period);
      expect(r.rated_at > ist(parseIsoDate(`${parts?.first}-01`), 0, 0), `${r.period_id} ${r.rated_at}`).toBe(true);
      expect(r.rated_at <= latest, r.rated_at).toBe(true);
    }
    for (const n of await rows<{ person_id: string; month: string; self_at: string }>('SELECT k.person_id, m.month, m.self_at FROM pilot_kpi_month m JOIN pilot_kpi k ON k.id = m.kpi_id')) {
      if (!mine.has(n.person_id)) continue;
      expect(n.self_at >= ist(parseIsoDate(`${n.month}-01`), 0, 0), `${n.month} ${n.self_at}`).toBe(true);
      expect(n.self_at <= latest, n.self_at).toBe(true);
    }
  });

  it('writes nothing on a second run', async () => {
    const before = (await rows<{ n: number }>('SELECT (SELECT count(*) FROM pilot_kpi) + (SELECT count(*) FROM pilot_kpi_month) + (SELECT count(*) FROM pilot_kpi_rating) + (SELECT count(*) FROM pilot_self_feedback) AS n'))[0]?.n;
    await applyStatements(env.DB, bulk);
    const after = (await rows<{ n: number }>('SELECT (SELECT count(*) FROM pilot_kpi) + (SELECT count(*) FROM pilot_kpi_month) + (SELECT count(*) FROM pilot_kpi_rating) + (SELECT count(*) FROM pilot_self_feedback) AS n'))[0]?.n;
    expect(after).toBe(before);
  });
});
