// Checks the committed font output (D90, 11 §3.1, §11.5) against the vendored Manrope itself, so a font update without a rerun of
// design/build_fonts.ts fails here. Arial is not read: CI has none.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXT_FILE, FEATURES, FONT_DIR, FONT_FILE, LICENCE, NEEDED, RANGES, SIZE_ADJUST, VENDOR, fallbackMetrics, pct } from './build_fonts.ts';
import { readFontTables } from './sfnt.ts';

const repo = join(FONT_DIR, '../../../..');
const css = readFileSync(join(FONT_DIR, 'fonts.css'), 'utf8');
const latin = readFontTables(readFileSync(join(FONT_DIR, FONT_FILE)));
const ext = readFontTables(readFileSync(join(FONT_DIR, EXT_FILE)));

/** The descriptors of every @font-face whose family is `family`. */
function faces(family: string): Record<string, string>[] {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)]
    .map((m) => m[1] ?? '')
    .filter((b) => b.includes(`font-family: "${family}";`))
    .map((block) =>
      Object.fromEntries(
        block
          .split(';')
          .map((d) => d.trim())
          .filter(Boolean)
          .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
      ),
    );
}

describe('Manrope (D90)', () => {
  it('is the vendored font, copied untouched: the same bytes as design/fonts/manrope', () => {
    for (const file of [FONT_FILE, EXT_FILE]) {
      const vendored = readFileSync(join(VENDOR, file));
      expect(readFileSync(join(FONT_DIR, file)).equals(vendored)).toBe(true);
      expect(vendored.toString('latin1', 0, 4)).toBe('wOF2');
    }
  });

  it('is a variable font with the weight axis, tabular and proportional figures, and the ₹ in the latin-ext file only', () => {
    expect(latin.axes).toEqual(['wght']);
    expect(ext.axes).toEqual(['wght']);
    for (const f of FEATURES) expect(latin.features.has(f)).toBe(true);
    expect(NEEDED.map(([c]) => c)).toEqual(['₹']);
    expect(latin.hasCodePoint(0x20b9)).toBe(false);
    expect(ext.hasCodePoint(0x20b9)).toBe(true);
  });

  it('has no arrow glyphs, so a change is drawn with an icon and never a text arrow', () => {
    for (const cp of [0x2197, 0x2198, 0x2191, 0x2193]) expect(latin.hasCodePoint(cp) && cp > 0x2196).toBe(false);
  });

  it('ships the OFL licence beside the fonts, and no email address', () => {
    const ofl = readFileSync(join(FONT_DIR, 'OFL.txt'), 'utf8');
    expect(ofl).toBe(readFileSync(LICENCE, 'utf8'));
    expect(readFileSync(join(VENDOR, 'OFL.txt'), 'utf8')).toBe(ofl);
    expect(ofl).toContain('SIL Open Font License, Version 1.1');
    expect(ofl).not.toMatch(/[\w.+-]+@[\w-]+\.\w/);
  });

  it('loads in two faces of one family, font-display swap, from the same origin, the whole weight axis, each with its own range', () => {
    const [a, b] = faces('Manrope');
    expect(faces('Manrope')).toHaveLength(2);
    expect(a?.['src']).toBe(`url("./${FONT_FILE}") format("woff2-variations")`);
    expect(b?.['src']).toBe(`url("./${EXT_FILE}") format("woff2-variations")`);
    for (const f of [a, b]) {
      expect(f?.['font-display']).toBe('swap');
      expect(f?.['font-weight']).toBe('200 800');
      expect(f?.['font-style']).toBe('normal');
    }
    expect(a?.['unicode-range']).toBe(RANGES.latin);
    expect(b?.['unicode-range']).toBe(RANGES.latinExt);
    expect(RANGES.latinExt).toContain('U+20A0-20AB,U+20AD-20C4'); // the ₹ (U+20B9) is in this range
    expect(css).not.toMatch(/https?:/); // NFR-16: no third-party font hosts
  });

  it('has the metric-matched fallback the font itself implies (11 §11.5 formulas)', () => {
    const [f] = faces('Manrope Fallback');
    const sizeAdjust = Number.parseFloat(f?.['size-adjust'] ?? '') / 100;
    expect(sizeAdjust).toBe(SIZE_ADJUST);
    expect(sizeAdjust).toBeGreaterThan(0.9);
    expect(sizeAdjust).toBeLessThan(1.2);
    const m = fallbackMetrics(latin, sizeAdjust);
    expect(f?.['ascent-override']).toBe(pct(m.ascentOverride));
    expect(f?.['descent-override']).toBe(pct(m.descentOverride));
    expect(f?.['line-gap-override']).toBe(pct(m.lineGapOverride));
    expect(f?.['src']).toBe('local("Arial"), local("ArialMT")');
  });

  it('is preloaded from the SPA, the latin file only, with crossorigin, pointing at the same file', () => {
    const html = readFileSync(join(repo, 'apps/pms-web/spa/index.html'), 'utf8');
    const links = html.match(/<link rel="preload"[^>]*>/g) ?? [];
    expect(links).toHaveLength(1);
    const link = links[0] ?? '';
    expect(link).toContain(`href="../../../packages/ui/src/fonts/${FONT_FILE}"`);
    expect(link).toContain('as="font"');
    expect(link).toContain('type="font/woff2"');
    expect(link).toMatch(/\scrossorigin(\s|=|\/|>)/);
  });

  it('is the only family in the stack, then its fallback and the system stack, with no Inter left', () => {
    const tokens = readFileSync(join(FONT_DIR, '../tokens.css'), 'utf8');
    expect(tokens).toContain("--font-sans: Manrope, 'Manrope Fallback', system-ui");
    expect(tokens + css).not.toMatch(/\bInter\b/);
  });
});
