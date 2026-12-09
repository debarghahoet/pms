// @vitest-environment node
// The pictures the invitation email points at (APP_ORIGIN/email/...): they exist, are PNGs at twice their display size,
// and are small enough for an inbox. Their sources are the SVGs in design/email/.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'public', 'email');
const PICTURES = [
  { name: 'hero.png', width: 1104, height: 480, maxBytes: 120_000 },
  { name: 'icon-goals.png', width: 96, height: 96, maxBytes: 8_000 },
  { name: 'icon-one-on-ones.png', width: 96, height: 96, maxBytes: 8_000 },
  { name: 'icon-feedback.png', width: 96, height: 96, maxBytes: 8_000 },
] as const;

describe('the invitation email pictures', () => {
  it.each(PICTURES)('$name is a $width by $height PNG under $maxBytes bytes', ({ name, width, height, maxBytes }) => {
    const bytes = readFileSync(join(DIR, name));
    expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(bytes.readUInt32BE(16)).toBe(width);
    expect(bytes.readUInt32BE(20)).toBe(height);
    expect(bytes.length).toBeLessThan(maxBytes);
  });
});
