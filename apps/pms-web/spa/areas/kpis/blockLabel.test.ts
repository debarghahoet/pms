// @vitest-environment node
// One wording for a check-in block everywhere (P12, F5): "Oct–Dec 2026" with an en dash, made only by `checkinBlockLabel`. A screen's words never
// spell a month range by hand, so no source file of the pilot's screens or server spells a month range with a hyphen (comments and tests included).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const FOLDERS = ['apps/pms-web/spa/areas', 'modules/pilot', 'packages/contracts/api', 'db/seed'];
const HYPHENATED_RANGE = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('the check-in block label', () => {
  it('is never spelled with a hyphen in the pilot source', () => {
    const offenders = FOLDERS.flatMap((folder) => sources(join(ROOT, folder))).filter((file) => HYPHENATED_RANGE.test(readFileSync(file, 'utf8')));
    expect(offenders.map((file) => file.slice(ROOT.length))).toEqual([]);
  });
});
