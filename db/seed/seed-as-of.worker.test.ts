// The seed at another as-of day (WI-LL-07): 5 January 2027, when Product's Q3 reviews are open, Q4's goals are
// being set and December's check-ins are in grace. Both tiers apply with every constraint in force.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations } from '../test-migrations.ts';
import { buildSeed, type Seed } from './build.ts';
import { currentKek, seedSealer } from './seal.ts';
import { SYNTHETIC_ONLY_GUARD, seedSql, tierStatements } from './sql.ts';

const sources = Object.entries(import.meta.glob<string>('../../config/**/*.yaml', { query: '?raw', import: 'default', eager: true })).map(
  ([path, text]) => ({ path: path.replace(/^(\.\.\/)+/, ''), text }),
);
const TEST_KEK = { CONTENT_KEK_V1: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8', KEK_CURRENT: '1' }; // not a secret

let seed: Seed;

async function apply(statements: readonly string[]): Promise<void> {
  for (let i = 0; i < statements.length; i += 250) await env.DB.batch(statements.slice(i, i + 250).map((s) => env.DB.prepare(s)));
}

beforeAll(async () => {
  await applyMigrations(env.DB);
  seed = await buildSeed({ sources, asOf: '2027-01-05' });
  await apply(await seedSql(seed, 'plain'));
});

describe('the seed on 5 January 2027', () => {
  it('opens Product\'s Q3 review with pending assignments in the plain tier', async () => {
    const rows = await env.DB.prepare(
      `SELECT a.kind, a.state, count(*) AS n FROM assignment a JOIN cycle c ON c.id = a.cycle_id
        WHERE c.family_key = 'quarterly' AND c.period_key = 'FY2026-Q3' AND c.state = 'open' GROUP BY 1, 2 ORDER BY 1, 2`,
    ).all<{ kind: string; state: string; n: number }>();
    expect(rows.results.map((r) => `${r.kind}:${r.state}`)).toEqual(['manager_review:pending', 'one_on_one:pending', 'self_review:pending']);
    expect((await env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  });

  it('applies the content tier on top', async () => {
    const kek = currentKek(TEST_KEK);
    if (!kek) throw new Error('no KEK');
    const sealer = await seedSealer(kek, seed.ops, 4, '2027-01-05T03:30:00.000Z');
    await apply([SYNTHETIC_ONLY_GUARD, ...sealer.header, ...(await tierStatements(seed.ops, 'content', sealer.seal))]);
    expect((await env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
    const goals = await env.DB.prepare(`SELECT count(*) AS n FROM goal WHERE period_key = 'FY2026-Q4'`).first<{ n: number }>();
    expect(goals?.n).toBeGreaterThan(0);
  });
});
