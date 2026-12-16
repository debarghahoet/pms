// The owner demo's pure checks: the CLI's refusal of any target but staging, and what the plan holds.
import { describe, expect, it } from 'vitest';
import { assertStagingTarget, buildOwnerDemo, keysOf, MAX_OWNERS, ownerSentinel, substituteOwners } from './owner-demo.ts';

const TOML = Object.values(import.meta.glob<string>('../../apps/pms-web/wrangler.toml', { query: '?raw', import: 'default', eager: true }))[0] ?? '';

describe('assertStagingTarget', () => {
  it('accepts pms-staging in the staging environment, as wrangler.toml names it', () => {
    expect(() => assertStagingTarget({ env: 'staging', database: 'pms-staging' }, TOML)).not.toThrow();
  });

  it('refuses production, any other environment and any other database', () => {
    expect(() => assertStagingTarget({ env: 'production', database: 'pms-prod' }, TOML)).toThrow(/refused/);
    expect(() => assertStagingTarget({ env: 'staging', database: 'pms-prod' }, TOML)).toThrow(/refused/);
    expect(() => assertStagingTarget({ env: '', database: 'pms-staging' }, TOML)).toThrow(/refused/);
    expect(() => assertStagingTarget({ env: 'prod', database: 'pms-staging' }, TOML)).toThrow(/refused/);
  });

  it('fails closed when wrangler.toml does not say which database is which', () => {
    const swapped = TOML.replace('database_name = "pms-staging"', 'database_name = "pms-prod"');
    expect(() => assertStagingTarget({ env: 'staging', database: 'pms-staging' }, swapped)).toThrow(/refused/);
    const same = TOML.replace('database_name = "pms-prod"', 'database_name = "pms-staging"');
    expect(() => assertStagingTarget({ env: 'staging', database: 'pms-staging' }, same)).toThrow(/refused/);
    expect(() => assertStagingTarget({ env: 'staging', database: 'pms-staging' }, '')).toThrow(/refused/);
  });
});

describe('the plan', () => {
  it('gives each slot people and sentinels of its own, and refuses an impossible number of owners', async () => {
    const seen = new Set<string>();
    for (let slot = 0; slot < MAX_OWNERS; slot++) {
      const k = keysOf(slot);
      for (const key of [k.owner, k.head, k.peer, ...k.reports]) {
        expect(seen.has(key), key).toBe(false);
        seen.add(key);
      }
      expect(ownerSentinel(slot)).toMatch(/^[0-9a-f-]{36}$/);
    }
    await expect(buildOwnerDemo({ asOf: '2026-12-10', owners: 0 })).rejects.toThrow(/owners/);
    await expect(buildOwnerDemo({ asOf: '2026-12-10', owners: MAX_OWNERS + 1 })).rejects.toThrow(/owners/);
    await expect(buildOwnerDemo({ asOf: 'tomorrow', owners: 1 })).rejects.toThrow(/as-of/);
  });

  it('writes the same rows for the same as-of day, and none dated after it', async () => {
    const a = await buildOwnerDemo({ asOf: '2026-12-10', owners: 1 });
    const b = await buildOwnerDemo({ asOf: '2026-12-10', owners: 1 });
    expect(JSON.stringify(a.ops)).toBe(JSON.stringify(b.ops));
    for (const op of a.ops) {
      if (op.op !== 'insert') continue;
      for (const [col, v] of Object.entries(op.row)) {
        if (typeof v === 'string' && /_at$/.test(col) && /^\d{4}-\d{2}-\d{2}T/.test(v) && op.table !== 'ws_meeting' && op.table !== 'ws_review_cycle') {
          expect(v.slice(0, 10) <= '2026-12-10', `${op.table}.${col} ${v}`).toBe(true);
        }
      }
    }
  });

  it('leaves no sentinel when substituted, and keeps a quoted id elsewhere alone', () => {
    const out = substituteOwners(`SELECT '${ownerSentinel(0)}', 'x'`, 1);
    expect(out).not.toContain(ownerSentinel(0));
    expect(out).toContain("'x'");
    expect(() => substituteOwners(`SELECT ${ownerSentinel(1)}`, 1)).toThrow(/sentinel/);
  });
});
