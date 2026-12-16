// The owner demo's refusals at the database: on a database that is not the seeded staging one (production's shape: migrations, the bootstrap admin and nothing
// else) the files abort with nothing written, and so do they where no owner has signed in yet.
import { env } from 'cloudflare:test';
import { ensureBootstrapAdmin } from '@pms/access';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations } from '../test-migrations.ts';
import { buildOwnerDemo, ownerDemoPlain } from './owner-demo.ts';
import { applyStatements } from './testkit.ts';

const AS_OF = '2026-12-10';
const NOW = `${AS_OF}T05:30:00.000Z` as IsoInstant;

const total = async (): Promise<number> => {
  const names = (await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'`).all<{ name: string }>()).results;
  let n = 0;
  for (const { name } of names) n += (await env.DB.prepare(`SELECT count(*) AS n FROM ${name}`).first<{ n: number }>())?.n ?? 0;
  return n;
};

beforeAll(async () => {
  await applyMigrations(env.DB);
});

describe('the owner demo on a database that is not seeded staging', () => {
  it('aborts with no owner who has signed in', async () => {
    const files = await ownerDemoPlain(await buildOwnerDemo({ asOf: AS_OF, owners: 1 }));
    const before = await total();
    await expect(applyStatements(env.DB, files)).rejects.toThrow(/guard_failed/);
    expect(await total()).toBe(before);
  });

  it('aborts on production’s shape: the bootstrap admin signed in, no seed', async () => {
    await ensureBootstrapAdmin(env.DB, { email: 'owner.demo@example.test', name: 'Owner Demo' }, { now: NOW, request: { requestId: 'guard-test' } }, new Budget(REQUEST_LIMITS));
    const files = await ownerDemoPlain(await buildOwnerDemo({ asOf: AS_OF, owners: 1 }));
    const before = await total();
    await expect(applyStatements(env.DB, files)).rejects.toThrow(/guard_failed/);
    expect(await total()).toBe(before);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM ws_objective').first<{ n: number }>())?.n).toBe(0);
  });
});
