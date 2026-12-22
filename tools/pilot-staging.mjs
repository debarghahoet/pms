// What the staging tools share: reading staging's D1 through wrangler, and finding the pilot's secret folder. Rows stay in memory and are
// never printed: a failed call reports wrangler's exit code and error stream only, not its output, which may hold people.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PILOT_CONFIG = 'apps/pms-web/wrangler.pilot.toml';

const env = () => ({ ...process.env, WRANGLER_SEND_METRICS: 'false' });

/** The rows of one read on staging's D1. */
export function readStaging(sql) {
  const res = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--config', PILOT_CONFIG, '--json', '--command', sql], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
    env: env(),
  });
  if (res.status !== 0) throw new Error(`wrangler d1 execute failed (${res.status ?? res.signal})\n${res.stderr ?? ''}`);
  let parsed;
  try {
    parsed = JSON.parse(res.stdout);
  } catch {
    // never the parser's own message: it quotes what it read, and that holds people
    throw new Error('wrangler d1 execute answered something that is not JSON');
  }
  if (!Array.isArray(parsed) || !Array.isArray(parsed[0]?.results)) throw new Error('unexpected wrangler --json output');
  return parsed[0].results;
}

/** `wrangler secret put <name>` on the pilot Worker, the value on stdin. */
export function putSecret(name, value) {
  const res = spawnSync('npx', ['wrangler', 'secret', 'put', name, '--config', PILOT_CONFIG], { cwd: repoRoot, input: value, stdio: ['pipe', 'inherit', 'inherit'], env: env() });
  if (res.status !== 0) throw new Error(`wrangler secret put ${name} failed (${res.status ?? res.signal})`);
}

/** `--secrets-dir`, else the nearest `pms-progress/.pilot-secrets` beside this checkout or above it (a worktree sits deeper than the repo). */
export function secretsDir(given) {
  if (given) return resolve(given);
  for (let dir = repoRoot; dirname(dir) !== dir; dir = dirname(dir)) {
    const found = join(dirname(dir), 'pms-progress', '.pilot-secrets');
    if (existsSync(found)) return found;
  }
  throw new Error('no pms-progress/.pilot-secrets found: pass --secrets-dir');
}
