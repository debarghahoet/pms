// Builds packages/ui/src/fonts/ from @fontsource-variable/inter (D90, 11 §3.1, §11.5).
//
//   node design/build_fonts.ts [<fallback font file>]
//
// 1. Copies the Latin, weight-axis variable WOFF2 and its OFL licence into packages/ui/src/fonts/.
// 2. Measures the metric-matched fallback: Inter's own tables against the fallback face's
//    (Arial by default, read in place from this machine and never copied into the repository).
// 3. Writes fonts.css (generated; never edit it by hand) and fails if any sample string's
//    width in the adjusted fallback differs from Inter's by more than 2% (11 §11.5).
//
// Run it once per font version, on a machine that has Arial, and commit the output. CI does
// not run it; design/build_fonts.test.ts checks the committed output against the font file.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFontTables, widthInEm } from './sfnt.ts';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FONT_DIR = join(repo, 'packages/ui/src/fonts');
export const FONT_FILE = 'inter-latin-wght-normal.woff2';
const PACKAGE = join(repo, 'node_modules/@fontsource-variable/inter');
const DEFAULT_FALLBACK = '/System/Library/Fonts/Supplemental/Arial.ttf';
export const TOLERANCE = 0.02; // 11 §11.5: each string's width within 2%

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
];
export const SAMPLES: readonly Sample[] = [...CHECKED, ...MORE];

export type FallbackMetrics = {
  sizeAdjust: number;
  ascentOverride: number;
  descentOverride: number;
  lineGapOverride: number;
};

/** 11 §11.5's formulas. Overrides are divided by size-adjust, because size-adjust scales them too. */
export function fallbackMetrics(web: ReturnType<typeof readFontTables>, sizeAdjust: number): FallbackMetrics {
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

/** The fonts.css note on the needed characters this font lacks; the test regenerates it from the font. */
export function glyphNote(font: ReturnType<typeof readFontTables>): string {
  const missing = NEEDED.filter(([c]) => !font.hasCodePoint(c.codePointAt(0) ?? 0));
  if (missing.length === 0) return ' * Every needed character outside Latin is in the file. ← and → are not needed (prose only).';
  const list = missing.map(([c, why]) => `${c} (${hex(c)}: ${why})`).join(', ');
  return ` * Needed but not in the file, so drawn by the next face: ${list}.\n * ← and → are not needed (prose only).`;
}

function main(argv: string[]): number {
  const fallbackPath = argv[0] ?? DEFAULT_FALLBACK;
  copyFileSync(join(PACKAGE, 'files', FONT_FILE), join(FONT_DIR, FONT_FILE));
  copyFileSync(join(PACKAGE, 'LICENSE'), join(FONT_DIR, 'OFL.txt'));
  const version = (JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as { version: string }).version;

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

  const css = `/*
 * fonts.css: GENERATED by design/build_fonts.ts. Do not edit by hand.
 * Inter (variable, weight axis, Latin subset) from @fontsource-variable/inter ${version}, SIL OFL 1.1 (OFL.txt).
 * D90, 11 §3.1 and §11.5: font-display optional, preloaded from the SPA's index.html, and a
 * metric-matched local fallback, so a late font never moves text (LS-11).
${glyphNote(web)}
 * Fallback measured against ${fallbackPath.split('/').pop()}: unitsPerEm ${fallback.unitsPerEm}, hhea ascender ${fallback.ascender},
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

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
