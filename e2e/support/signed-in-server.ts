// The server of the signed-in e2e run (playwright.signed-in.config.ts), started as its webServer:
//   1. a staging-mode build of the SPA (the persona sign-in is a staging-only route, apps/pms-web/src/routes.ts);
//   2. a fresh local D1 in its own folder, migrated, then loaded with the synthetic seed (db/seed);
//   3. `wrangler dev --env staging --local` with the run's random secrets as --var.
// Local only: every wrangler call passes --local, nothing remote is reached and nothing is stored beyond the persist
// folder. The secrets come from the environment (signed-in-env.ts) and are scrubbed from everything this prints,
// because wrangler lists the --var values in its start-up banner.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { runSecret, runSecretValues, SIGNED_IN_ORIGIN, SIGNED_IN_PERSIST, SIGNED_IN_PORT } from './signed-in-env.ts';

const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CONTENT_KEK_V1: runSecret('PMS_E2E_CONTENT_KEK'), KEK_CURRENT: '1' };
const secrets = runSecretValues();
const scrub = (text: string) => secrets.reduce((out, s) => out.split(s).join('***'), text);
const config = ['--config', 'apps/pms-web/wrangler.toml'];
const local = ['--local', '--env', 'staging', '--persist-to', SIGNED_IN_PERSIST];

function step(title: string, cmd: string, args: string[]): void {
  process.stdout.write(`signed-in e2e: ${title}\n`);
  const res = spawnSync(cmd, args, { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) {
    process.stderr.write(scrub(`${res.stdout}${res.stderr}`));
    process.stderr.write(`signed-in e2e: "${title}" failed\n`);
    process.exit(1);
  }
}

rmSync(SIGNED_IN_PERSIST, { recursive: true, force: true });
step('building the SPA in staging mode', 'npm', ['run', 'build', '--', '--mode', 'staging']);
step('migrating the local database', 'npx', ['--no-install', 'wrangler', 'd1', 'migrations', 'apply', 'DB', ...local, ...config]);
step('writing the seed', 'npm', ['run', 'db:seed']);
for (const file of ['seed-plain.sql', 'seed-content.sql']) {
  step(`loading ${file}`, 'npx', ['--no-install', 'wrangler', 'd1', 'execute', 'DB', ...local, ...config, '--yes', '--file', `dist/seed/${file}`]);
}

const vars: Record<string, string> = {
  APP_ORIGIN: SIGNED_IN_ORIGIN,
  ALLOWED_HD: 'synthetic.example',
  KEK_CURRENT: '1',
  PERSONA_ACCESS_CODE: runSecret('PMS_E2E_ACCESS_CODE'),
  SESSION_PEPPER: runSecret('PMS_E2E_SESSION_PEPPER'),
  COOKIE_KEY: runSecret('PMS_E2E_COOKIE_KEY'),
  CONTENT_KEK_V1: runSecret('PMS_E2E_CONTENT_KEK'),
};
process.stdout.write(`signed-in e2e: starting wrangler dev on ${SIGNED_IN_ORIGIN}\n`);
// wrangler directly, not through npx, so the stop signal reaches it (it then stops workerd)
const server = spawn(
  'node_modules/.bin/wrangler',
  [
    'dev', ...config, '--env', 'staging', '--local', '--ip', '127.0.0.1', '--port', String(SIGNED_IN_PORT),
    '--persist-to', SIGNED_IN_PERSIST, '--show-interactive-dev-session=false',
    ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`]),
  ],
  { env, stdio: ['ignore', 'pipe', 'pipe'] },
);
server.stdout.on('data', (chunk: Buffer) => process.stdout.write(scrub(chunk.toString())));
server.stderr.on('data', (chunk: Buffer) => process.stderr.write(scrub(chunk.toString())));
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => server.kill(signal));
