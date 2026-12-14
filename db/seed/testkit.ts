// The seed in Worker tests (WI-LL-07's testkit): a migrated test D1 with the seed applied as CI applies its files.
// Vite reads the definitions (import.meta.glob), so this runs under Vitest only, never in a deployed Worker.
//   const seed = await seedTestDatabase(env.DB);                      // both tiers, as of DEFAULT_AS_OF
//   const seed = await seedTestDatabase(env.DB, { content: false });  // the plain tier alone
//   const seed = await seedTestDatabase(env.DB, { asOf: '2027-01-05' });
// The content opens with `importKeks(TEST_KEK)` and the platform's key ring.
import { applyMigrations } from '../test-migrations.ts';
import { buildSeed, type Seed } from './build.ts';
import { currentKek, seedSealer } from './seal.ts';
import { SYNTHETIC_ONLY_GUARD, seedSql, tierStatements } from './sql.ts';

/** config/'s definitions, at their repository paths. */
export const SEED_SOURCES = Object.entries(import.meta.glob<string>('../../config/**/*.yaml', { query: '?raw', import: 'default', eager: true })).map(
  ([path, text]) => ({ path: path.replace(/^(\.\.\/)+/, ''), text }),
);

/** The tests' KEK: 32 bytes 0…31, base64url, as `importKeks` reads it. Not a secret, and never a deployed key. */
export const TEST_KEK: Readonly<Record<string, string>> = { CONTENT_KEK_V1: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8', KEK_CURRENT: '1' };

/** Runs statements as `wrangler d1 execute --file` does, in batches; each batch is one transaction. */
export async function applyStatements(db: D1Database, statements: readonly string[]): Promise<void> {
  for (let i = 0; i < statements.length; i += 250) await db.batch(statements.slice(i, i + 250).map((s) => db.prepare(s)));
}

/** The content tier's file, sealed with `secrets`' current KEK (the CLI's seed-content.sql). */
export async function contentStatements(seed: Seed, secrets: Readonly<Record<string, string>> = TEST_KEK): Promise<string[]> {
  const kek = currentKek(secrets);
  if (!kek) throw new Error('seed: no current KEK in the secrets');
  const sealer = await seedSealer(kek, seed.ops, 4, `${seed.asOf}T03:30:00.000Z`);
  return [SYNTHETIC_ONLY_GUARD, ...sealer.header, ...(await tierStatements(seed.ops, 'content', sealer.seal))];
}

/** Migrates `db` and applies the plain tier, then the content tier unless `content` is false. */
export async function seedTestDatabase(db: D1Database, options: { readonly asOf?: string; readonly content?: boolean; readonly peopleOnly?: boolean } = {}): Promise<Seed> {
  await applyMigrations(db);
  const seed = await buildSeed({ sources: SEED_SOURCES, ...(options.asOf ? { asOf: options.asOf } : {}), ...(options.peopleOnly ? { peopleOnly: true } : {}) });
  await applyStatements(db, await seedSql(seed, 'plain'));
  if (options.content !== false) await applyStatements(db, await contentStatements(seed));
  return seed;
}
