// Settings of the signed-in e2e run (playwright.signed-in.config.ts), shared by the config, the server script and
// the tests. The four secrets are made at random once per run, in memory: the config sets them in its own process
// environment, and the server and the test workers inherit them. They are never written to a file and never printed.
import { randomBytes } from 'node:crypto';

export const SIGNED_IN_PORT = Number(process.env.E2E_SIGNED_IN_PORT ?? 8798); // 8799 is the signed-out run, 8787 `npm run dev:api`
export const SIGNED_IN_ORIGIN = `http://127.0.0.1:${SIGNED_IN_PORT}`;
/** A folder of its own, wiped at the start of each run, so the database is always freshly migrated and seeded. */
export const SIGNED_IN_PERSIST = '.wrangler/e2e-signed-in';

const names = ['PMS_E2E_ACCESS_CODE', 'PMS_E2E_SESSION_PEPPER', 'PMS_E2E_COOKIE_KEY', 'PMS_E2E_CONTENT_KEK'] as const;
type Name = (typeof names)[number];

/** Makes any of the run's secrets that the environment does not hold yet, so a worker started later reads the same ones. */
export function ensureRunSecrets(): void {
  process.env.PMS_E2E_ACCESS_CODE ||= randomBytes(24).toString('hex'); // 48 characters
  process.env.PMS_E2E_SESSION_PEPPER ||= randomBytes(32).toString('base64');
  process.env.PMS_E2E_COOKIE_KEY ||= randomBytes(32).toString('base64'); // 32 bytes of base64 (the cookie key's format)
  process.env.PMS_E2E_CONTENT_KEK ||= randomBytes(32).toString('base64'); // 32 bytes of base64 (the content KEK's format)
}

export function runSecret(name: Name): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: the signed-in run's config makes it (ensureRunSecrets)`);
  return value;
}

export function runSecretValues(): string[] {
  return names.map(runSecret);
}
