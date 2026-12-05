// Shared by db/tools/generate.mjs and db/tools/schema.mjs. Node only; the Worker code never imports this.
// The local D1 is the staging database's local copy, through the same config the apps use (14 §4).
// Nothing here can reach a remote database: every wrangler call passes --local, and metrics are off.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { splitStatements } from '../migrations.ts';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const migrationsDir = join(repoRoot, 'db', 'migrations');

const WRANGLER_DB = ['pms-staging', '--local', '--env', 'staging', '--config', 'apps/pms-web/wrangler.toml'];

/** The migration files in the order wrangler applies them: by their numeric prefix. None before the first. */
export function listMigrations() {
  if (!existsSync(migrationsDir)) return [];
  return readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10) || (a < b ? -1 : 1));
}

export function readMigration(file) {
  return readFileSync(join(migrationsDir, file), 'utf8');
}

/** All migrations applied to an in-memory SQLite: a quick structural view for the generator. */
export function applyInMemory() {
  const db = new DatabaseSync(':memory:');
  for (const file of listMigrations()) {
    for (const stmt of splitStatements(readMigration(file))) {
      try {
        db.exec(stmt);
      } catch (e) {
        throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
      }
    }
  }
  return db;
}

export function run(cmd, args, { capture = false } = {}) {
  const res = spawnSync(cmd, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  if (res.status !== 0) {
    if (capture) process.stderr.write(`${res.stdout ?? ''}${res.stderr ?? ''}`);
    throw new Error(`${cmd} ${args.join(' ')} exited with ${res.status ?? res.signal}`);
  }
  return res.stdout ?? '';
}

/** `wrangler d1 migrations apply` on the local staging copy, optionally in its own folder. */
export function applyLocal(persistTo) {
  const persist = persistTo ? ['--persist-to', persistTo] : [];
  run('npx', ['wrangler', 'd1', 'migrations', 'apply', ...WRANGLER_DB, ...persist], { capture: true });
}

/** `wrangler d1 execute --file` on the local staging copy (the seed, WI-LL-07). */
export function executeLocalFile(file) {
  run('npx', ['wrangler', 'd1', 'execute', ...WRANGLER_DB, '--yes', '--file', file], { capture: true });
}

/** Rows of one SELECT on the local staging copy. */
export function queryLocal(sql, persistTo) {
  const persist = persistTo ? ['--persist-to', persistTo] : [];
  const out = run('npx', ['wrangler', 'd1', 'execute', ...WRANGLER_DB, ...persist, '--json', '--command', sql], { capture: true });
  const parsed = JSON.parse(out);
  if (!Array.isArray(parsed) || parsed.length !== 1 || !Array.isArray(parsed[0].results)) throw new Error('unexpected wrangler --json output');
  return parsed[0].results;
}
