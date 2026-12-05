// Test only: db/migrations applied to a Worker test's local D1 (vitest.config.ts binds it as DB).
// Any lane's `*.worker.test.ts` can start from the real schema:
//   import { applyMigrations } from '<path>/db/test-migrations.ts';
//   beforeAll(() => applyMigrations(env.DB));
// Vite reads the files (import.meta.glob), so this runs under Vitest only, never in a deployed Worker.
import { applyD1Migrations, type D1Migration } from 'cloudflare:test';
import { splitStatements } from './migrations.ts';

const files = import.meta.glob<string>('./migrations/*.sql', { query: '?raw', import: 'default', eager: true });

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** Every migration in the order wrangler applies them (by numeric prefix), split at the breakpoints. */
export const MIGRATIONS: readonly D1Migration[] = Object.keys(files)
  .sort((a, b) => Number.parseInt(fileName(a), 10) - Number.parseInt(fileName(b), 10))
  .map((path) => ({ name: fileName(path), queries: splitStatements(files[path] ?? '') }));

/** Applies every migration not yet applied, recording them in `d1_migrations` as wrangler does. */
export function applyMigrations(db: D1Database): Promise<void> {
  return applyD1Migrations(db, [...MIGRATIONS]);
}
