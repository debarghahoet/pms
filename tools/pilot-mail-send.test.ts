// Sending email is opt-in from the deploy (P12 review, ACC-3): the pilot's deploy workflow passes `--var MAIL_SEND:on`, and no wrangler
// file (which the local site also reads) sets it, so a local run with SMTP secrets in it still only captures.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../', import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8');

describe('MAIL_SEND', () => {
  it('is passed by the pilot deploy workflow', () => {
    expect(read('.github/workflows/deploy-pilot.yml')).toMatch(/--var "MAIL_SEND:on"/);
  });

  it('is set in no wrangler file and no other workflow', () => {
    const files = readdirSync(new URL('apps/pms-web/', root))
      .filter((name) => /^wrangler.*\.toml$/.test(name))
      .map((name) => `apps/pms-web/${name}`);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) expect(read(file), file).not.toContain('MAIL_SEND');
    for (const name of readdirSync(new URL('.github/workflows/', root)).filter((n) => n !== 'deploy-pilot.yml')) {
      expect(read(`.github/workflows/${name}`), name).not.toContain('MAIL_SEND');
    }
  });
});
