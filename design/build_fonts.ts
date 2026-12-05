// Builds packages/ui/src/fonts/ from inter-ui's variable Inter (D90, 11 §3.1, §11.5).
//
//   node design/build_fonts.ts [<fallback font file>]
//
// 1. Subsets inter-ui's InterVariable.woff2 with subset-font (D90's "subset once"): the Latin
//    set plus the needed characters (₹, ≈), the weight axis only, and the features browsers
//    apply by default plus tnum. Copies the font's OFL licence.
// 2. Measures the metric-matched fallback: Inter's own tables against the fallback face's
//    (Arial by default, read in place from this machine and never copied into the repository).
// 3. Writes fonts.css (generated; never edit it by hand) and fails if any sample string's
//    width in the adjusted fallback differs from Inter's by more than 2% (11 §11.5).
//
// Run it once per font version, on a machine that has Arial, and commit the output. CI does
// not run it; design/build_fonts.test.ts checks the committed output against the source font.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import { type FontTables, readFontTables, widthInEm } from './sfnt.ts';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FONT_DIR = join(repo, 'packages/ui/src/fonts');
export const FONT_FILE = 'inter-latin-wght-normal.woff2'; // the name the SPA preloads; still Latin, weight axis, upright
export const PACKAGE = join(repo, 'node_modules/inter-ui');
export const SOURCE = join(PACKAGE, 'variable/InterVariable.woff2');
/**
 * The licence as Google Fonts ships the same release, Inter 4.001: the same OFL 1.1 and copyright
 * holders as inter-ui's LICENSE.txt, whose copyright line carries an email address, and the repo
 * holds none (standing rule).
 */
export const LICENCE = join(repo, 'node_modules/@fontsource-variable/inter/LICENSE');
const DEFAULT_FALLBACK = '/System/Library/Fonts/Supplemental/Arial.ttf';
export const TOLERANCE = 0.02; // 11 §11.5: each string's width within 2%

/**
 * The Latin set: Google Fonts' Latin subset, the unicode-range of the file the first build
 * shipped (@fontsource-variable/inter 5.3.0). It covers 11 §3.1's Basic Latin, Latin-1, general
 * punctuation, € and −, and adds ı Œ œ ™ ↑ ↓ and a few marks. ← and → are not needed (prose only).
 */
export const LATIN: readonly (readonly [number, number])[] = [
  [0x0000, 0x00ff], [0x0131, 0x0131], [0x0152, 0x0153], [0x02bb, 0x02bc], [0x02c6, 0x02c6], [0x02da, 0x02da],
  [0x02dc, 0x02dc], [0x0304, 0x0304], [0x0308, 0x0308], [0x0329, 0x0329], [0x2000, 0x206f], [0x20ac, 0x20ac],
  [0x2122, 0x2122], [0x2191, 0x2191], [0x2193, 0x2193], [0x2212, 0x2212], [0x2215, 0x2215], [0xfeff, 0xfeff],
  [0xfffd, 0xfffd],
];
/** The features kept: those browsers apply by default, and tnum for tabular figures (11 §3.3). */
export const FEATURES: readonly string[] = ['ccmp', 'locl', 'mark', 'mkmk', 'kern', 'liga', 'clig', 'calt', 'rlig', 'rvrn', 'tnum'];
/** Optical size pinned at its default, 14, the text cut: one weight axis (D90), and hmtx's widths hold. */
export const AXES = { opsz: 14 } as const;

/** [text, tabular]: `tabular` strings are drawn with tabular numerals (11 §3.3), so they are measured with 'tnum'. */
type Sample = readonly [string, boolean];

/** 11 §11.5's five checked kinds: a task title, a "Visible to" line, a DueBadge, a 280-character pointer, a table row. */
export const CHECKED: readonly Sample[] = [
  ['Check-in with your report · Tech growth check-ins · February 2027', false],
  ['Visible to: you · your manager (manager) · Future managers see shared notes and released outcomes only · HR only through an open case, and you would be told · Not visible to System admins', false],
  ['Due Fri 11 Dec · in 3 days', true],
  ['Shipped the billing migration two weeks early and wrote the runbook the on-call team now uses. Next quarter: pair with the newer engineers on reviews, and take the lead on the reporting rewrite, with a first design ready for discussion by the middle of March and a pilot by April.', false],
  ['Tech growth check-ins · February 2027 · Draft · Due Fri 26 Feb · 3 of 5 done', true],
];

/** Other typical product strings (synthetic, from 09 §3 and §9): they weigh in on size-adjust and are reported, not checked. */
export const MORE: readonly Sample[] = [
  ['My tasks', false],
  ['Overdue by 2 days (was due Wed 9 Dec)', true],
  ['Not started · Draft · Submitted · Returned for edit · Approved · Released · Acknowledged · Not acknowledged · Missed · Waived', false],
  ['Saved 10:42 IST · Saving… · Not saved: retrying', true],
  ['Data as of: loaded Wed 24 Feb 02:10 IST', true],
  ['37 people · 25 you run · 12 run for you', true],
  ['Release all approved (9)', true],
  ['This draft was saved from another tab at 10:41 IST. Load that version or keep this one.', false],
  ['Add at least 2 pointers. The reason for disabling is always shown as text next to the button.', false],
  ['Ratings below 3 need earlier concerns on record or a justification in this cycle.', false],
  ['212 of 280 characters', true],
  ['Below standard (≈ 2 on the company scale)', false],
];
export const SAMPLES: readonly Sample[] = [...CHECKED, ...MORE];

export type FallbackMetrics = {
  sizeAdjust: number;
  ascentOverride: number;
  descentOverride: number;
  lineGapOverride: number;
};

/** 11 §11.5's formulas. Overrides are divided by size-adjust, because size-adjust scales them too. */
export function fallbackMetrics(web: FontTables, sizeAdjust: number): FallbackMetrics {
  const scale = web.unitsPerEm * sizeAdjust;
  return {
    sizeAdjust,
    ascentOverride: web.ascender / scale,
    descentOverride: Math.abs(web.descender) / scale,
    lineGapOverride: web.lineGap / scale,
  };
}

/** Percentages as CSS writes them: 4 decimals, trailing zeros dropped. */
export const pct = (x: number): string => `${Number((x * 100).toFixed(4))}%`;

/**
 * Characters outside Latin that product copy needs, from a review of 09, 11 and 12 (5 Dec 2026).
 * ← and → (U+2190, U+2192) appear there only in the documents' own prose, so they are not needed.
 */
export const NEEDED: readonly (readonly [string, string])[] = [
  ['₹', '09 §9.4 money, CMP-10 units'],
  ['≈', '09 §9.3 rating labels'],
];

const hex = (c: string): string => `U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`;

/** Every character the subset asks for: the Latin set, then the needed ones. */
export function subsetText(): string {
  let text = '';
  for (const [from, to] of LATIN) for (let c = from; c <= to; c++) text += String.fromCodePoint(c);
  return text + NEEDED.map(([c]) => c).join('');
}

/** The fonts.css note on the needed characters this font lacks; the test regenerates it from the font. */
export function glyphNote(font: FontTables): string {
  const missing = NEEDED.filter(([c]) => !font.hasCodePoint(c.codePointAt(0) ?? 0));
  if (missing.length === 0) return ' * Every needed character outside Latin is in the file (₹, ≈). ← and → are not needed (prose only).';
  const list = missing.map(([c, why]) => `${c} (${hex(c)}: ${why})`).join(', ');
  return ` * Needed but not in the file, so drawn by the next face: ${list}.\n * ← and → are not needed (prose only).`;
}

/** The fonts.css note on the needed characters the fallback lacks, which the 2% check therefore can't cover. */
export function fallbackNote(fallback: FontTables, name: string): string {
  const missing = NEEDED.filter(([c]) => !fallback.hasCodePoint(c.codePointAt(0) ?? 0)).map(([c]) => `${c} (${hex(c)})`);
  if (missing.length === 0) return ` * ${name} has every needed character, so the 2% check covers them.`;
  return ` * ${name} has no ${missing.join(' or ')}, so the 2% check can't cover a string with it: if Inter misses the\n * first render, the next face in --font-sans draws it, at its own width.`;
}

async function main(argv: string[]): Promise<number> {
  const fallbackPath = argv[0] ?? DEFAULT_FALLBACK;
  const subset = await subsetFont(readFileSync(SOURCE), subsetText(), {
    targetFormat: 'woff2',
    variationAxes: { ...AXES },
    keepFeatures: [...FEATURES],
  });
  writeFileSync(join(FONT_DIR, FONT_FILE), subset);
  copyFileSync(LICENCE, join(FONT_DIR, 'OFL.txt'));
  const version = (file: string): string => (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
  const interUi = version(join(PACKAGE, 'package.json'));
  const subsetter = version(join(repo, 'node_modules/subset-font/package.json'));

  const web = readFontTables(readFileSync(join(FONT_DIR, FONT_FILE)));
  const fallback = readFontTables(readFileSync(fallbackPath));
  const webTotal = SAMPLES.reduce((sum, [s, tab]) => sum + widthInEm(web, s, tab), 0);
  const fallbackTotal = SAMPLES.reduce((sum, [s, tab]) => sum + widthInEm(fallback, s, tab), 0);
  // Round size-adjust first, so the CSS and the checks use the same number.
  const sizeAdjust = Number((webTotal / fallbackTotal).toFixed(4));
  const m = fallbackMetrics(web, sizeAdjust);

  let worst = 0;
  for (const sample of SAMPLES) {
    const [s, tab] = sample;
    const diff = Math.abs(widthInEm(fallback, s, tab) * sizeAdjust - widthInEm(web, s, tab)) / widthInEm(web, s, tab);
    const checked = CHECKED.includes(sample);
    if (checked) worst = Math.max(worst, diff);
    console.log(`${(diff * 100).toFixed(2).padStart(5)}% ${checked ? 'checked' : 'info   '} ${s.length > 60 ? `${s.slice(0, 57)}...` : s}`);
  }
  console.log(`size-adjust ${pct(sizeAdjust)}; worst checked string ${(worst * 100).toFixed(2)}% (limit ${TOLERANCE * 100}%)`);

  const fallbackName = fallbackPath.split('/').pop() ?? fallbackPath;
  const css = `/*
 * fonts.css: GENERATED by design/build_fonts.ts. Do not edit by hand.
 * Inter (variable, weight axis; optical size pinned at 14) from inter-ui ${interUi}, SIL OFL 1.1 (OFL.txt).
 * Subset by subset-font ${subsetter} to the Latin set plus ₹ and ≈, keeping ${FEATURES.filter((f) => web.features.has(f)).join(', ')}.
 * D90, 11 §3.1 and §11.5: font-display optional, preloaded from the SPA's index.html, and a
 * metric-matched local fallback, so a late font never moves text (LS-11).
${glyphNote(web)}
${fallbackNote(fallback, fallbackName)}
 * Fallback measured against ${fallbackName}: unitsPerEm ${fallback.unitsPerEm}, hhea ascender ${fallback.ascender},
 * descender ${fallback.descender}, line gap ${fallback.lineGap}. Inter: unitsPerEm ${web.unitsPerEm}, ascender ${web.ascender},
 * descender ${web.descender}, line gap ${web.lineGap}. size-adjust is the ratio of the sample strings' advance widths.
 */
@font-face {
  font-family: "Inter";
  font-style: normal;
  font-weight: 400 500;
  font-display: optional;
  src: url("./${FONT_FILE}") format("woff2");
}
@font-face {
  font-family: "Inter Fallback";
  src: local("Arial"), local("ArialMT");
  size-adjust: ${pct(m.sizeAdjust)};
  ascent-override: ${pct(m.ascentOverride)};
  descent-override: ${pct(m.descentOverride)};
  line-gap-override: ${pct(m.lineGapOverride)};
}
`;
  writeFileSync(join(FONT_DIR, 'fonts.css'), css);
  console.log(`wrote ${join('packages/ui/src/fonts', 'fonts.css')}`);
  if (worst > TOLERANCE) {
    console.error(`FAILED: a checked string differs by ${(worst * 100).toFixed(2)}%, over the ${TOLERANCE * 100}% limit`);
    return 1;
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(await main(process.argv.slice(2)));
