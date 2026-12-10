// Parity between build_tokens.ts and the Python reference, build_tokens.py (D96).
// Both run on the real DESIGN.md and on one mutated copy per check, (a) to (g), plus the media,
// parse-error and squircle paths. Each pair must agree byte for byte: tokens.css, tables.md,
// the report on stdout, stderr and the exit code. Delete the .py file to retire the reference;
// the parity cases then skip, and the self-checks below keep testing the port on its own.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { ParseError, Tokens, parseYamlSubset } from './build_tokens.ts';

const here = dirname(fileURLToPath(import.meta.url));
const PY = join(here, 'build_tokens.py');
const TS = join(here, 'build_tokens.ts');
const DESIGN = readFileSync(join(here, 'DESIGN.md'), 'utf8');
const work = mkdtempSync(join(tmpdir(), 'tokens-parity-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

type Run = { code: number | null; stdout: string; stderr: string; tokens: string | null; tables: string | null };

let runs = 0;
function run(impl: 'py' | 'ts', design: string): Run {
  const dir = join(work, `${impl}-${runs++}`);
  mkdirSync(join(dir, 'out'), { recursive: true });
  writeFileSync(join(dir, 'DESIGN.md'), design);
  const args = ['DESIGN.md', 'out', '--tables-dir', 'out'];
  const r =
    impl === 'py'
      ? spawnSync('python3', ['-I', '-B', PY, ...args], { cwd: dir, encoding: 'utf8' })
      : spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', TS, ...args], { cwd: dir, encoding: 'utf8' });
  if (r.error) throw r.error;
  const read = (f: string): string | null => (existsSync(join(dir, 'out', f)) ? readFileSync(join(dir, 'out', f), 'utf8') : null);
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, tokens: read('tokens.css'), tables: read('tables.md') };
}

/** DESIGN.md with one exact substring replaced; the substring must occur once, so a drifting source fails loudly. */
function mutate(from: string, to: string): string {
  const parts = DESIGN.split(from);
  if (parts.length !== 2) throw new Error(`expected exactly one ${JSON.stringify(from)} in DESIGN.md, found ${parts.length - 1}`);
  return parts.join(to);
}

// [name, DESIGN.md text, the failure tag the mutation must trigger (null: none)]
const CASES: [string, string, string | null][] = [
  ['the real DESIGN.md', DESIGN, null],
  ['references: a dangling reference', mutate('\n  text: "{colors.gray-900}"', '\n  text: "{colors.gray-950}"'), 'FAIL [refs]'],
  ['(a) contrast: muted text too light', mutate('gray-600: "#596375"', 'gray-600: "#8F8F8F"'), 'FAIL [a]'],
  ['(b) nesting: the popover inset misses the scale', mutate('    container: "{rounded.popover}"\n    inset: "{spacing.1}"', '    container: "{rounded.popover}"\n    inset: "{spacing.1-5}"'), 'FAIL [b]'],
  ['(c) control heights: a padding that does not add up', mutate('    content: "{typography.control.lineHeight}"\n    paddingBlock: 7px\n', '    content: "{typography.control.lineHeight}"\n    paddingBlock: 8px\n'), 'FAIL [c]'],
  ['(d) grid: a layout value off the grid', mutate('measure: 640px', 'measure: 642px'), 'FAIL [d]'],
  ['(e) components: a raw value', mutate('    padding: "{spacing.card}"', '    padding: "20px"'), 'FAIL [e]'],
  ['(f) ladder: a step that does not increase', mutate('card: "{spacing.tight} < {spacing.group} < {spacing.body} < {spacing.card}"', 'card: "{spacing.group} < {spacing.group} < {spacing.body} < {spacing.card}"'), 'FAIL [f]'],
  ['(g) baseline: a motion duration', mutate('fast: 120ms', 'fast: 150ms'), 'FAIL [g]'],
  ['(g) derivations: a tint that is not the mix', mutate('blue-50: "#F1F0FD"', 'blue-50: "#F1F0FE"'), 'FAIL [g]'],
  ['(g) brand blue used as text', mutate('text-link: "{colors.blue-700}"', 'text-link: "{colors.blue-600}"'), 'FAIL [g]'],
  ['media: an override of no base token', mutate('    layout-gutter: "{spacing.6}"', '    layout-gutters: "{spacing.6}"'), 'FAIL [media]'],
  ['squircles switched on', mutate('squircle-when-supported: "off"', 'squircle-when-supported: "on"'), null],
  ['parse error: a duplicate key', mutate('  gray-0: "#FFFFFF"\n', '  gray-0: "#FFFFFF"\n  gray-0: "#FFFFFF"\n'), 'PARSE ERROR'],
  ['parse error: a tab in the indentation', mutate('  gray-50: "#F2F4F8"', '\tgray-50: "#F2F4F8"'), 'PARSE ERROR'],
];

describe.skipIf(!existsSync(PY))('build_tokens.ts matches build_tokens.py byte for byte', () => {
  it.each(CASES)('%s', (_name, design, tag) => {
    const py = run('py', design);
    const ts = run('ts', design);
    expect(ts.code).toBe(py.code);
    expect(ts.stdout).toBe(py.stdout);
    expect(ts.stderr).toBe(py.stderr);
    expect(ts.tokens).toBe(py.tokens);
    expect(ts.tables).toBe(py.tables);
    if (tag === null) expect(py.code).toBe(0);
    else {
      expect(py.code).toBe(1);
      expect(`${py.stdout}${py.stderr}`).toContain(tag);
    }
  });
});

describe('build_tokens.ts on its own', () => {
  it('reproduces the committed tokens.css from DESIGN.md (the CI diff step, D96)', () => {
    const ts = run('ts', DESIGN);
    expect(ts.code).toBe(0);
    expect(ts.tokens).toBe(readFileSync(join(here, '../packages/ui/src/tokens.css'), 'utf8'));
    expect(ts.stdout).toContain('ALL CHECKS PASSED');
  });

  // The cases of parser_selftest.py, the Python reference's parser tests, against the port.
  it.each([
    ['a:\n  b: "#106CF7"   # comment with # hash\n', ['a', 'b'], '#106CF7'],
    ['s:\n  0-5: 2px\n  2xl: 24px\n', ['s', '0-5'], '2px'],
    ['s:\n  0-5: 2px\n  2xl: 24px\n', ['s', '2xl'], '24px'],
    ["f:\n  sans: \"Manrope, 'Segoe UI', sans-serif\"\n", ['f', 'sans'], "Manrope, 'Segoe UI', sans-serif"],
    ["f:\n  q: 'it''s'\n  e: \"say \\\"hi\\\"\"\n", ['f', 'q'], "it's"],
    ["f:\n  q: 'it''s'\n  e: \"say \\\"hi\\\"\"\n", ['f', 'e'], 'say "hi"'],
    ['r:\n  "0": 0px\n  u: cubic-bezier(0.2, 0, 0, 1) # easing\n', ['r', '0'], '0px'],
    ['r:\n  "0": 0px\n  u: cubic-bezier(0.2, 0, 0, 1) # easing\n', ['r', 'u'], 'cubic-bezier(0.2, 0, 0, 1)'],
  ])('parses %j', (text, [g, k], want) => {
    const g1 = parseYamlSubset(text).root.get(g as string);
    expect(g1 instanceof Map ? g1.get(k as string) : undefined).toBe(want);
  });

  it('keeps key order, even for keys that look like integers', () => {
    const s = parseYamlSubset('s:\n  "0": 0px\n  0-5: 2px\n  "1": 4px\n  "10": 40px\n  "2": 8px\n').root.get('s');
    expect(s instanceof Map ? [...s.keys()] : []).toEqual(['0', '0-5', '1', '10', '2']);
  });

  it.each([
    ['a:\n  b: 1\n  b: 2\n', 'duplicate key'],
    ['a:\nb: 1\n', 'key with no value'],
    ['a:\n  - x\n', 'list'],
    ['a:\n  b: "unterminated\n', 'unterminated string'],
    ['a:\n  b: "x" trailing\n', 'text after quoted value'],
    ['a:\n\tb: 1\n', 'tab indentation'],
  ])('rejects %j (%s)', (text) => {
    expect(() => parseYamlSubset(text)).toThrow(ParseError);
  });

  it.each([
    ['c:\n  x: "{c.y}"\n', /unresolved reference \{c\.y\}/],
    ['c:\n  x: "{c.y}"\n  y: "{c.x}"\n', /circular reference: c\.x -> c\.y -> c\.x/],
    ['c:\n  x: "{c.m}"\n  m:\n    k: 1\n', /points at a map/],
  ])('rejects the reference in %j', (text, message) => {
    expect(() => new Tokens(parseYamlSubset(text).root).get('c.x')).toThrow(message);
  });
});
