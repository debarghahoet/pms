// Migration 0019: everyone already here gets a PMS employee ID, oldest first; everyone after gets the next one, however they are
// written; it never changes and is never given twice.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { writeAdmins } from './seed/admins.ts';
import { tierStatements } from './seed/sql.ts';
import { applyMigrations, MIGRATIONS } from './test-migrations.ts';

const at = MIGRATIONS.findIndex((m) => m.name.startsWith('0019_'));

const insert = (id: string, createdAt = '2026-02-01T00:00:00.000Z') =>
  env.DB.prepare(
    `INSERT INTO person (id, work_email, display_name, employment_type, status, created_via, created_at, updated_at)
     VALUES (?1, ?1 || '@synthetic.example', 'Synthetic', 'employee', 'active', 'hr', ?2, ?2)`,
  ).bind(id, createdAt);

const ids = async (): Promise<Record<string, string>> =>
  Object.fromEntries((await env.DB.prepare('SELECT id, pms_employee_id FROM person').all<{ id: string; pms_employee_id: string }>()).results.map((r) => [r.id, r.pms_employee_id]));

const last = async (): Promise<number | undefined> => (await env.DB.prepare('SELECT last FROM pms_employee_counter WHERE id = 1').first<{ last: number }>())?.last;

beforeAll(async () => {
  await applyD1Migrations(env.DB, MIGRATIONS.slice(0, at));
  await env.DB.batch([insert('c', '2026-03-01T00:00:00.000Z'), insert('b', '2026-01-01T00:00:00.000Z'), insert('a', '2026-01-01T00:00:00.000Z')]);
  await applyMigrations(env.DB);
});

describe('the PMS employee ID', () => {
  it('is given to everyone already here by when they were added, then by id', async () => {
    expect(await ids()).toEqual({ a: 'PMS-00001', b: 'PMS-00002', c: 'PMS-00003' });
    expect(await last()).toBe(3);
  });

  it('is given to each new row, differently for two in one batch', async () => {
    await env.DB.batch([insert('d'), insert('e')]);
    expect(await ids()).toMatchObject({ d: 'PMS-00004', e: 'PMS-00005' });
  });

  it('can never be changed or cleared', async () => {
    for (const value of ['PMS-09999', 'PMS-00002', null]) {
      await expect(env.DB.prepare(`UPDATE person SET pms_employee_id = ?1, version = version + 1 WHERE id = 'a'`).bind(value).run()).rejects.toThrow(/pms_employee_id_fixed/);
    }
    expect((await ids()).a).toBe('PMS-00001');
  });

  it('is not given again after a row is deleted, and a row that is not written takes none', async () => {
    await env.DB.prepare(`DELETE FROM person WHERE id = 'e'`).run();
    await env.DB.prepare(`INSERT OR IGNORE INTO person (id, work_email, display_name, employment_type, status, created_via, created_at, updated_at) SELECT * FROM (SELECT 'x', 'x@synthetic.example', 'X', 'employee', 'active', 'hr', '2026-02-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z') WHERE 0`).run();
    await insert('f').run();
    expect((await ids()).f).toBe('PMS-00006');
  });

  it('is given to the seeded people, once', async () => {
    const statements = await tierStatements(writeAdmins().ops, 'plain');
    const run = () => env.DB.batch(statements.map((s) => env.DB.prepare(s)));
    await run();
    const seeded = await env.DB.prepare(`SELECT pms_employee_id FROM person WHERE length(id) > 1`).all<{ pms_employee_id: string }>();
    expect(seeded.results.length).toBeGreaterThan(0);
    expect(new Set(seeded.results.map((r) => r.pms_employee_id)).size).toBe(seeded.results.length);
    expect(seeded.results.every((r) => /^PMS-\d{5}$/.test(r.pms_employee_id))).toBe(true);
    const before = await last();
    await run();
    expect(await last()).toBe(before);
  });

  it('grows past five digits by itself', async () => {
    await env.DB.prepare('UPDATE pms_employee_counter SET last = 99999').run();
    await insert('g').run();
    expect((await ids()).g).toBe('PMS-100000');
  });
});
