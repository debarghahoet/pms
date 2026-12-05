// Checks the committed font output (D90, 11 §3.1, §11.5) against the font file itself, so a font
// update without a rerun of design/build_fonts.ts fails here. Arial is not read: CI has none.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECKED, FONT_DIR, FONT_FILE, NEEDED, fallbackMetrics, glyphNote, pct } from './build_fonts.ts';
import { readFontTables } from './sfnt.ts';

const repo = join(FONT_DIR, '../../../..');
const css = readFileSync(join(FONT_DIR, 'fonts.css'), 'utf8');
const woff2 = readFileSync(join(FONT_DIR, FONT_FILE));
const inter = readFontTables(woff2);

/** The descriptors of the @font-face whose family is `family`. */
function face(family: string): Record<string, string> {
  const blocks = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1] ?? '');
  const block = blocks.find((b) => b.includes(`font-family: "${family}";`));
  if (!block) throw new Error(`no @font-face for ${family}`);
  return Object.fromEntries(
    block
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
  );
}

describe('Inter (D90)', () => {
  it('ships the package file unchanged, with its licence', () => {
    const pkg = join(repo, 'node_modules/@fontsource-variable/inter');
    expect(woff2.equals(readFileSync(join(pkg, 'files', FONT_FILE)))).toBe(true);
    expect(readFileSync(join(FONT_DIR, 'OFL.txt'), 'utf8')).toBe(readFileSync(join(pkg, 'LICENSE'), 'utf8'));
    expect(woff2.toString('latin1', 0, 4)).toBe('wOF2');
  });

  it('loads with font-display: optional, from the same origin, at weights 400 and 500 only', () => {
    const f = face('Inter');
    expect(f['font-display']).toBe('optional');
    expect(f['src']).toBe(`url("./${FONT_FILE}") format("woff2")`);
    expect(f['font-weight']).toBe('400 500');
    expect(css).not.toMatch(/https?:/); // NFR-16: no third-party font hosts
  });

  it('has the metric-matched fallback the font itself implies (11 §11.5 formulas)', () => {
    const f = face('Inter Fallback');
    const sizeAdjust = Number.parseFloat(f['size-adjust'] ?? '') / 100;
    expect(sizeAdjust).toBeGreaterThan(0.9);
    expect(sizeAdjust).toBeLessThan(1.2);
    const m = fallbackMetrics(inter, sizeAdjust);
    expect(f['ascent-override']).toBe(pct(m.ascentOverride));
    expect(f['descent-override']).toBe(pct(m.descentOverride));
    expect(f['line-gap-override']).toBe(pct(m.lineGapOverride));
    expect(f['src']).toBe('local("Arial"), local("ArialMT")');
  });

  it('keeps tabular numerals and every character of the checked strings (11 §18.2)', () => {
    expect(inter.features.has('tnum')).toBe(true);
    const missing = [...new Set(CHECKED.flatMap(([s]) => [...s]))].filter((c) => !inter.hasCodePoint(c.codePointAt(0) ?? 0));
    expect(missing).toEqual([]);
  });

  it('says which needed characters the file lacks, as the font itself shows', () => {
    expect(css).toContain(glyphNote(inter));
    expect(NEEDED.map(([c]) => c)).toEqual(['₹', '≈']);
  });

  it('is preloaded from the SPA with crossorigin, pointing at the same file', () => {
    const html = readFileSync(join(repo, 'apps/pms-web/spa/index.html'), 'utf8');
    const link = html.match(/<link rel="preload"[^>]*>/)?.[0] ?? '';
    expect(link).toContain(`href="../../../packages/ui/src/fonts/${FONT_FILE}"`);
    expect(link).toContain('as="font"');
    expect(link).toContain('type="font/woff2"');
    expect(link).toMatch(/\scrossorigin(\s|=|\/|>)/);
  });
});
