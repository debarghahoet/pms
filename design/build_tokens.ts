// Build tokens.css from DESIGN.md and check the design system's rules (D96).
//
// Usage:
//     node design/build_tokens.ts DESIGN.md <outdir> [--tables-dir DIR]
//
//     <outdir>        where tokens.css is written (packages/ui/src in this repository)
//     --tables-dir    if given, tables.md (markdown tables of every token) is written there
//
// The TypeScript port of build_tokens.py (D96: one language), Node standard library only. Node
// runs it directly (type stripping), so it uses erasable syntax only. Its output is byte-identical
// to the Python reference: tokens.css, tables.md, the report on stdout and the exit code
// (build_tokens.test.ts proves it while the Python file exists). DESIGN.md's YAML front matter is
// the single source of truth. This script:
//   1. parses a small YAML subset (nested maps; quoted and unquoted scalars; comments);
//   2. resolves {group.token} and {group.token.field} references, failing on any that
//      does not resolve, points at a map, or is circular;
//   3. writes tokens.css (generated; never edit it by hand);
//   4. runs the checks below and exits non-zero if any fails:
//        (a) contrast: text pairs >= 4.5:1, non-text pairs >= 3:1, exemptions listed
//        (b) nesting: concentric radii land on radius tokens (incl. outer 10, inset 4 -> 6)
//        (c) control heights: line-height + 2 x padding-block + borders = size, in the
//            base and touch contexts of the emitted CSS
//        (d) grid: line-heights, spaces, sizes and layout values on the 4 px grid
//            (2 px half-steps where 11 §4 allows them)
//        (e) components reference existing tokens only (no raw hex or px)
//        (f) spacing ladder: inside a group < between groups < container padding
//        (g) baseline conformance (the fixed scales in 11), derivations, primitive use, "#106CF7 is never text"
// Where Python's behaviour depends on a detail (dict order, float formatting, repr), the port
// reproduces it: YAML maps are Maps, so keys keep their order even when they look like integers.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// --------------------------------------------------------------------------- errors
const FAILURES: string[] = [];

function say(line = ''): void {
  process.stdout.write(`${line}\n`);
}

function fail(check: string, msg: string): void {
  FAILURES.push(`[${check}] ${msg}`);
  say(`  FAIL [${check}] ${msg}`);
}

export class ParseError extends Error {}
class KeyError extends Error {}

/** Python's repr() of a str, for messages that quote input. */
export function pyRepr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if (ch === '\\') out += '\\\\';
    else if (ch === q) out += `\\${q}`;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (c < 0x20 || c === 0x7f) out += `\\x${c.toString(16).padStart(2, '0')}`;
    else out += ch;
  }
  return q + out + q;
}

/** Python's format-spec padding: `{s:<n}` and `{s:>n}`. */
const left = (s: string, n: number): string => s.padEnd(n);
const right = (s: string, n: number): string => s.padStart(n);
const pyStrip = (s: string): string => s.replace(/^\s+|\s+$/g, '');
const stripBraces = (s: string): string => s.replace(/^[{}]+|[{}]+$/g, '');

// --------------------------------------------------------------------------- YAML subset
export type YNode = string | YMap;
export type YMap = Map<string, YNode>;
export type Path = readonly string[];
const pathKey = (p: Path): string => p.join('\u0000');

const KEY_RE = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s:#'"][^:#]*?))\s*:(?:\s+|$)(.*)$/;

function parseDouble(s: string, lineno: number): [string, string] {
  const escapes: Record<string, string> = { n: '\n', t: '\t', '"': '"', '\\': '\\' };
  let out = '';
  let i = 1;
  while (i < s.length) {
    const c = s[i] as string;
    if (c === '\\') {
      if (i + 1 >= s.length) throw new ParseError(`line ${lineno}: bad escape`);
      const n = s[i + 1] as string;
      const e = escapes[n];
      if (e === undefined) throw new ParseError(`line ${lineno}: unsupported escape \\${n}`);
      out += e;
      i += 2;
      continue;
    }
    if (c === '"') return [out, s.slice(i + 1)];
    out += c;
    i += 1;
  }
  throw new ParseError(`line ${lineno}: unterminated double-quoted string`);
}

function parseSingle(s: string, lineno: number): [string, string] {
  let out = '';
  let i = 1;
  while (i < s.length) {
    const c = s[i] as string;
    if (c === "'") {
      if (i + 1 < s.length && s[i + 1] === "'") {
        out += "'";
        i += 2;
        continue;
      }
      return [out, s.slice(i + 1)];
    }
    out += c;
    i += 1;
  }
  throw new ParseError(`line ${lineno}: unterminated single-quoted string`);
}

/** Returns [value, comment]. A null value means 'a nested map follows'. */
function scalar(restIn: string, lineno: number): [string | null, string] {
  let rest = pyStrip(restIn);
  if (rest === '' || rest.startsWith('#')) return [null, rest.startsWith('#') ? pyStrip(rest.slice(1)) : ''];
  const first = rest[0] as string;
  if (first === '"' || first === "'") {
    const [val, tailRaw] = (first === '"' ? parseDouble : parseSingle)(rest, lineno);
    const tail = pyStrip(tailRaw);
    if (tail && !tail.startsWith('#')) throw new ParseError(`line ${lineno}: text after a quoted value: ${pyRepr(tail)}`);
    return [val, tail ? pyStrip(tail.slice(1)) : ''];
  }
  if ('[{&*!|>-'.includes(first) && !/^-?\d/.test(rest)) {
    throw new ParseError(`line ${lineno}: unsupported YAML syntax ${pyRepr(rest.slice(0, 12))} (flow, anchors, blocks and lists are not in the subset)`);
  }
  const m = /\s#/.exec(rest);
  let comment = '';
  if (m) {
    comment = pyStrip(rest.slice(m.index + m[0].length));
    rest = rest.slice(0, m.index).replace(/\s+$/, '');
  }
  return [rest, comment];
}

export function parseYamlSubset(text: string, firstLine = 1): { root: YMap; comments: Map<string, string> } {
  const root: YMap = new Map();
  const comments = new Map<string, string>();
  const stack: [number, YMap, Path][] = [[-1, root, []]];
  let pending: [number, Path] | null = null;
  text.split('\n').forEach((raw, offset) => {
    const lineno = firstLine + offset;
    if (pyStrip(raw) === '' || raw.replace(/^\s+/, '').startsWith('#')) return;
    if (raw.slice(0, raw.length - raw.replace(/^\s+/, '').length).includes('\t')) throw new ParseError(`line ${lineno}: tab in indentation`);
    const indent = raw.length - raw.replace(/^ +/, '').length;
    const line = pyStrip(raw);
    if (line.startsWith('- ')) throw new ParseError(`line ${lineno}: lists are not in the YAML subset`);
    if (pending !== null) {
      if (indent <= pending[0]) throw new ParseError(`line ${lineno - 1}: key '${pending[1].join('.')}' has no value`);
      pending = null;
    }
    while (indent <= (stack[stack.length - 1] as [number, YMap, Path])[0]) stack.pop();
    const [, parent, ppath] = stack[stack.length - 1] as [number, YMap, Path];
    const m = KEY_RE.exec(line);
    if (!m) throw new ParseError(`line ${lineno}: expected 'key: value', got ${pyRepr(line)}`);
    const key = m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2].replaceAll("''", "'") : pyStrip(m[3] ?? '');
    if (parent.has(key)) throw new ParseError(`line ${lineno}: duplicate key '${[...ppath, key].join('.')}'`);
    const [value, comment] = scalar(m[4] ?? '', lineno);
    const path = [...ppath, key];
    if (comment) comments.set(pathKey(path), comment);
    if (value === null) {
      const child: YMap = new Map();
      parent.set(key, child);
      stack.push([indent, child, path]);
      pending = [indent, path];
    } else {
      parent.set(key, value);
    }
  });
  if (pending !== null) throw new ParseError(`key '${(pending as [number, Path])[1].join('.')}' has no value at end of front matter`);
  return { root, comments };
}

export function readFrontMatter(path: string): [string, number] {
  // Python's text mode reads with universal newlines.
  const lines = readFileSync(path, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  if (lines.length === 0 || pyStrip(lines[0] as string) !== '---') throw new ParseError("DESIGN.md must start with a '---' front-matter line");
  for (let i = 1; i < lines.length; i++) {
    if (pyStrip(lines[i] as string) === '---') return [lines.slice(1, i).join('\n'), 2];
  }
  throw new ParseError("front matter has no closing '---'");
}

// --------------------------------------------------------------------------- references
const REF_SRC = String.raw`\{([A-Za-z0-9_\-]+(?:\.[A-Za-z0-9_\-]+)+)\}`;
const refAll = (): RegExp => new RegExp(REF_SRC, 'g');
const REF_FULL = new RegExp(`^${REF_SRC}$`);

export class Tokens {
  tree: YMap;
  cache = new Map<string, string>();

  constructor(tree: YMap) {
    this.tree = tree;
  }

  lookup(path: string): YNode {
    let node: YNode = this.tree;
    for (const part of path.split('.')) {
      if (typeof node === 'string' || !node.has(part)) throw new KeyError(path);
      node = node.get(part) as YNode;
    }
    return node;
  }

  resolve(value: YNode, stack: readonly string[] = []): string {
    if (typeof value !== 'string') throw new TypeError('cannot resolve a map');
    return value.replace(refAll(), (_m, ref: string) => {
      if (stack.includes(ref)) throw new Error(`circular reference: ${[...stack, ref].join(' -> ')}`);
      let target: YNode;
      try {
        target = this.lookup(ref);
      } catch (e) {
        if (e instanceof KeyError) throw new Error(`unresolved reference {${ref}}`);
        throw e;
      }
      if (typeof target !== 'string') {
        // A whole text style may be referenced, as in the base format's
        // components (typography: "{typography.label}"). Any other map is an error.
        const parts = ref.split('.');
        if (parts.length === 2 && parts[0] === 'typography') return `text-style:${parts[1]}`;
        throw new Error(`reference {${ref}} points at a map, not a value`);
      }
      if (!this.cache.has(ref)) this.cache.set(ref, this.resolve(target, [...stack, ref]));
      return this.cache.get(ref) as string;
    });
  }

  get(path: string): string {
    return this.resolve(this.lookup(path), [path]);
  }
}

function fullRef(value: YNode | undefined): string | null {
  if (typeof value !== 'string') return null;
  const m = REF_FULL.exec(pyStrip(value));
  return m ? (m[1] as string) : null;
}

function* walk(tree: YMap, prefix: Path = []): Generator<[Path, string]> {
  for (const [k, v] of tree) {
    if (typeof v === 'string') yield [[...prefix, k], v];
    else yield* walk(v, [...prefix, k]);
  }
}

/** A child map, or an empty one (Python's tree.get(group, {})). */
function group(tree: YMap, key: string): YMap {
  const v = tree.get(key);
  return v instanceof Map ? v : new Map();
}

function mapAt(tree: YMap, key: string): YMap {
  const v = tree.get(key);
  if (!(v instanceof Map)) throw new KeyError(key);
  return v;
}

function field(m: YNode | undefined, key: string): string {
  if (!(m instanceof Map)) throw new KeyError(key);
  const v = m.get(key);
  if (typeof v !== 'string') throw new KeyError(key);
  return v;
}

// --------------------------------------------------------------------------- units and colour
type Colour = [number, number, number, number];

function px(value: string): number {
  const v = pyStrip(value);
  if (v === '0' || v === '0px') return 0;
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(v);
  if (!m) throw new Error(`not a px length: ${pyRepr(value)}`);
  return Number.parseFloat(m[1] as string);
}

function fmtPx(x: number): string {
  if (x >= 9999) return 'full';
  return Number.isInteger(x) ? String(Math.trunc(x)) : x.toFixed(2).replace(/0+$/, '').replace(/\.+$/, '');
}

function parseColour(value: string): Colour {
  const v = pyStrip(value);
  let m = /^#([0-9A-Fa-f]{6})$/.exec(v);
  if (m) {
    const h = m[1] as string;
    return [Number.parseInt(h.slice(0, 2), 16), Number.parseInt(h.slice(2, 4), 16), Number.parseInt(h.slice(4, 6), 16), 1.0];
  }
  m = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/.exec(v);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  throw new Error(`not a colour: ${pyRepr(value)}`);
}

function composite(fg: Colour, bg: Colour): Colour {
  const a = fg[3];
  if (bg[3] !== 1.0) throw new Error('background must be opaque after compositing');
  return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1.0];
}

function hexOf(c: Colour): string {
  return `#${c
    .slice(0, 3)
    .map((x) => Math.floor(x + 0.5).toString(16).toUpperCase().padStart(2, '0'))
    .join('')}`;
}

function luminance(c: Colour): number {
  const lin = (x: number): number => {
    const v = x / 255.0;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

function contrast(a: Colour, b: Colour): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const trunc2 = (x: number): string => (Math.floor(x * 100) / 100).toFixed(2);

function mix(a: Colour, pct: number, b: Colour): Colour {
  const ch = (i: 0 | 1 | 2): number => Math.floor(b[i] + (a[i] - b[i]) * pct + 0.5);
  return [ch(0), ch(1), ch(2), 1.0];
}

// --------------------------------------------------------------------------- CSS names
const PRIMITIVE_RE = /^(blue|gray|green|amber|red|mint|sky|purple)-\d+$/;
const TYPE_FIELDS: Record<string, string> = {
  fontSize: '', lineHeight: '-lh', fontWeight: '-weight', letterSpacing: '-tracking', fontFamily: '-family', fontVariantNumeric: '-numeric',
};
const SIMPLE: Record<string, string> = {
  rounded: '--radius-', spacing: '--space-', sizes: '--size-', icons: '--size-icon-', elevation: '--', z: '--z-',
  motion: '--motion-', layout: '--layout-', breakpoints: '--breakpoint-',
};

function cssName(path: Path): string | null {
  const [g, k] = path;
  if (g === 'colors' && path.length === 2) return PRIMITIVE_RE.test(k as string) ? `--${k}` : `--color-${k}`;
  if (g === 'font' && path.length === 2) return `--font-${k}`;
  if (g === 'typography' && path.length === 3 && Object.hasOwn(TYPE_FIELDS, path[2] as string)) return `--text-${k}${TYPE_FIELDS[path[2] as string]}`;
  if (g !== undefined && Object.hasOwn(SIMPLE, g) && path.length === 2) return `${SIMPLE[g]}${k}`;
  if (g === 'shape' && path.length === 2 && k === 'corner') return '--corner-shape';
  if (g === 'controls' && path.length === 3 && path[2] === 'paddingBlock') return `--size-${k}-padding-block`;
  return null;
}

const SECTION_ORDER: [string, (p: Path) => boolean][] = [
  ['Primitives: colour', (p) => p[0] === 'colors' && PRIMITIVE_RE.test(p[1] as string)],
  ['Semantic: colour', (p) => p[0] === 'colors' && !PRIMITIVE_RE.test(p[1] as string)],
  ['Semantic: font', (p) => p[0] === 'font'],
  ['Semantic: text (scale, then roles)', (p) => p[0] === 'typography'],
  ['Semantic: space', (p) => p[0] === 'spacing'],
  ['Semantic: radius', (p) => p[0] === 'rounded'],
  ['Semantic: corner shape', (p) => p[0] === 'shape'],
  ['Semantic: size', (p) => p[0] === 'sizes' || p[0] === 'icons'],
  ['Semantic: size (declared control padding; checked by (c))', (p) => p[0] === 'controls'],
  ['Semantic: shadow', (p) => p[0] === 'elevation'],
  ['Semantic: z-index', (p) => p[0] === 'z'],
  ['Semantic: motion', (p) => p[0] === 'motion'],
  ['Semantic: layout', (p) => p[0] === 'layout'],
  ['Semantic: breakpoints (for reference and JS; media queries must use the literal values)', (p) => p[0] === 'breakpoints'],
];

// --------------------------------------------------------------------------- main
export function main(argv: readonly string[]): number {
  const args = [...argv];
  let tablesDir: string | null = null;
  const ti = args.indexOf('--tables-dir');
  if (ti !== -1) {
    if (ti + 1 >= args.length) {
      process.stderr.write('--tables-dir needs a folder\n');
      return 2;
    }
    tablesDir = args[ti + 1] as string;
    args.splice(ti, 2);
  }
  if (args.length !== 2) {
    process.stderr.write('Usage:\n    node design/build_tokens.ts DESIGN.md <outdir> [--tables-dir DIR]\n');
    return 2;
  }
  const [designPath, outdir] = args as [string, string];

  let tree: YMap;
  let comments: Map<string, string>;
  try {
    const [fm, first] = readFrontMatter(designPath);
    ({ root: tree, comments } = parseYamlSubset(fm, first));
  } catch (e) {
    if (e instanceof ParseError) {
      process.stderr.write(`PARSE ERROR: ${e.message}\n`);
      return 1;
    }
    throw e;
  }
  const T = new Tokens(tree);

  say(`build_tokens.py: checks for ${designPath.split('/').pop()}`);
  say('='.repeat(78));

  // ---- resolve every scalar once, so a bad reference anywhere fails loudly
  say('\nReferences');
  const resolved = new Map<string, string>();
  for (const [path, raw] of walk(tree)) {
    try {
      resolved.set(pathKey(path), T.resolve(raw, [path.join('.')]));
    } catch (e) {
      if (e instanceof TypeError || e instanceof KeyError) throw e;
      fail('refs', `${path.join('.')}: ${(e as Error).message}`);
    }
  }
  if (FAILURES.length) return finish(1);
  let nRefs = 0;
  for (const [, v] of walk(tree)) nRefs += (v.match(refAll()) ?? []).length;
  say(`  ok: ${nRefs} references resolved, none circular or dangling`);
  const res = (p: Path): string => resolved.get(pathKey(p)) as string;

  // ---- CSS variable map
  const emit: [Path, string, string, Path | null][] = [];
  const cssvals = new Map<string, string>();
  for (const [path, raw] of walk(tree)) {
    const name = cssName(path);
    if (!name) continue;
    if (cssvals.has(name)) fail('names', `duplicate custom property ${name}`);
    const ref = fullRef(raw);
    cssvals.set(name, res(path));
    emit.push([path, name, raw, ref ? ref.split('.') : null]);
  }

  const cssValue = (refpath: Path | null, resolvedValue: string): string => {
    const n = refpath ? cssName(refpath) : null;
    return n ? `var(${n})` : resolvedValue;
  };

  // ---- media contexts
  const bp = new Map<string, number>();
  for (const k of group(tree, 'breakpoints').keys()) bp.set(k, px(T.get(`breakpoints.${k}`)));
  const bpOf = (k: string): number => {
    const v = bp.get(k);
    if (v === undefined) throw new KeyError(k);
    return v;
  };
  const mediaQueries: Record<string, string> = {
    tablet: `@media (max-width: ${(bpOf('lg') - 0.02).toFixed(2)}px)`,
    touch: `@media (max-width: ${(bpOf('sm') - 0.02).toFixed(2)}px)`,
    print: '@media print',
    'reduced-motion': '@media (prefers-reduced-motion: reduce)',
  };
  const media = new Map<string, [string, string, string][]>();
  for (const [ctx, overrides] of group(tree, 'media')) {
    if (!Object.hasOwn(mediaQueries, ctx)) {
      fail('media', `unknown media context '${ctx}'`);
      continue;
    }
    const list: [string, string, string][] = [];
    media.set(ctx, list);
    if (!(overrides instanceof Map)) continue;
    for (const [key, raw] of overrides) {
      const name = `--${key}`;
      if (!cssvals.has(name)) {
        fail('media', `${ctx}: overrides ${name}, which is not a base token`);
        continue;
      }
      const ref = typeof raw === 'string' ? fullRef(raw) : null;
      const r = res(['media', ctx, key]);
      list.push([name, cssValue(ref ? ref.split('.') : null, r), r]);
    }
  }

  // ---- write tokens.css
  const css: string[] = [];
  css.push('/*');
  css.push(' * tokens.css: GENERATED by build_tokens.py from DESIGN.md. Do not edit by hand.');
  css.push(" * Change DESIGN.md's front matter, then run:");
  css.push(' *   python3 -I build_tokens.py DESIGN.md . --tables-dir <work folder>');
  css.push(' * Component CSS uses the semantic tokens only (never primitives, raw hex or px;');
  css.push(' * 0 and 1px hairlines excepted).');
  css.push(' */');
  css.push('');
  css.push(':root {');
  for (const [title, pred] of SECTION_ORDER) {
    const rows = emit.filter((e) => pred(e[0]));
    if (!rows.length) continue;
    css.push(`  /* ${title} */`);
    for (const [path, name, , refpath] of rows) css.push(`  ${name}: ${cssValue(refpath, res(path))};`);
    css.push('');
  }
  if (css[css.length - 1] === '') css.pop();
  css.push('}');
  const labels: Record<string, string> = {
    tablet: 'below 1024 px', touch: 'below 600 px: touch sizes (09 §10.5)', print: 'print (09 §10.5, D65)', 'reduced-motion': 'reduced motion: no motion',
  };
  for (const ctx of ['tablet', 'touch', 'print', 'reduced-motion']) {
    const list = media.get(ctx);
    if (!list) continue;
    css.push('');
    css.push(`/* ${labels[ctx]} */`);
    css.push(`${mediaQueries[ctx]} {`);
    css.push('  :root {');
    for (const [name, value] of list) css.push(`    ${name}: ${value};`);
    css.push('  }');
    css.push('}');
  }
  css.push('');
  const sw = group(tree, 'shape').get('squircle-when-supported') ?? 'off';
  if (sw !== 'on' && sw !== 'off') fail('g', 'shape.squircle-when-supported must be "on" or "off"');
  const block = ['@supports (corner-shape: squircle) {', '  :root {', '    --corner-shape: squircle;', '  }', '}'];
  css.push('/* The squircle switch (D93). The radius maths is the same for both shapes.');
  css.push(`   It is ${sw === 'on' ? 'ON.' : 'off in v1, because NFR-20 still includes browsers without corner-shape.'}`);
  css.push('   To switch, set shape.squircle-when-supported to "on" in DESIGN.md and rebuild. */');
  if (sw === 'on') css.push(...block);
  else css.push('/*', ...block, '*/');
  const outPath = `${outdir.replace(/\/+$/, '')}/tokens.css`;
  writeFileSync(outPath, `${css.join('\n')}\n`, 'utf8');
  let nMedia = 0;
  for (const v of media.values()) nMedia += v.length;
  say(`  wrote ${outPath}: ${emit.length} custom properties, ${nMedia} media overrides`);

  const tables: string[] = []; // markdown for tables.md

  // ================================================================ (a) contrast
  say('\n(a) Contrast (WCAG 2.2 relative luminance; ratios truncated, never rounded up)');
  // self-test against the measured baseline table (11 §2.1)
  const baselineTable: [string, number[]][] = [
    ['#106CF7', [4.66, 4.46, 4.37, 4.08, 3.77, 4.66]],
    ['#0B5BD6', [6.03, 5.78, 5.67, 5.29, 4.88, 6.03]],
    ['#0B5092', [8.15, 7.81, 7.66, 7.14, 6.6, 8.15]],
  ];
  const bgs = ['#FFFFFF', '#FAFAFA', '#F6F8FA', '#E8F1FB', '#DEE8F8'];
  let stOk = true;
  const stRows: [string, number[]][] = [];
  for (const [fg, expected] of baselineTable) {
    const got = [...bgs.map((b) => contrast(parseColour(fg), parseColour(b))), contrast(parseColour('#FFFFFF'), parseColour(fg))];
    stRows.push([fg, got]);
    got.forEach((g, i) => {
      const e = expected[i] as number;
      if (Math.abs(Math.round(g * 100) / 100 - e) > 0.0051) {
        stOk = false;
        fail('a', `self-test: ${fg} gives ${g.toFixed(4)}, the baseline says ${e}`);
      }
    });
  }
  say(stOk ? '  self-test: the measured baseline table is reproduced' : '  self-test FAILED');
  tables.push('## Contrast self-test (reproduces the measured baseline table)\n');
  tables.push('| Colour | On #FFFFFF | On #FAFAFA | On #F6F8FA | On #E8F1FB | On #DEE8F8 | White text on it |');
  tables.push('|---|---|---|---|---|---|---|');
  for (const [fg, got] of stRows) tables.push(`| ${fg} | ${got.map((g) => g.toFixed(3)).join(' | ')} |`);
  tables.push('');

  const PAIR_RE = /^(exempt\s+)?(\{[^}]+\})\s+on\s+(\{[^}]+\})(?:\s+over\s+(\{[^}]+\}))?(?:\s+min\s+([\d.]+))?\s*(?::\s*(.*))?$/;
  type Row = { key: string; fgn: string; fgh: string; bgn: string; bgh: string; r: number; minv: string; kind: string; status: string; reason: string };
  const rows: Row[] = [];
  for (const [key, raw] of group(tree, 'contrast_pairs')) {
    const m = typeof raw === 'string' ? PAIR_RE.exec(raw) : null;
    if (!m) {
      fail('a', `contrast_pairs.${key}: cannot read ${pyRepr(String(raw))}`);
      continue;
    }
    const [, exempt, fgr, bgr, baser, minv, reason] = m as unknown as [string, string?, string?, string?, string?, string?, string?];
    if (exempt && !reason) fail('a', `contrast_pairs.${key}: an exemption needs a reason`);
    if (!exempt && !minv) {
      fail('a', `contrast_pairs.${key}: no minimum`);
      continue;
    }
    let fg: Colour;
    let bg: Colour;
    try {
      fg = parseColour(T.resolve(fgr as string));
      bg = parseColour(T.resolve(bgr as string));
      if (bg[3] < 1.0) {
        if (!baser) throw new Error("translucent background needs 'over'");
        bg = composite(bg, parseColour(T.resolve(baser)));
      }
      if (fg[3] < 1.0) fg = composite(fg, bg);
    } catch (e) {
      if (e instanceof TypeError || e instanceof KeyError) throw e;
      fail('a', `contrast_pairs.${key}: ${(e as Error).message}`);
      continue;
    }
    const r = contrast(fg, bg);
    const kind = exempt ? 'exempt' : Number(minv) >= 4.5 ? 'text' : 'non-text';
    const ok = Boolean(exempt) || r >= Number(minv);
    const status = exempt ? 'EXEMPT' : ok ? 'PASS' : 'FAIL';
    rows.push({
      key, fgn: stripBraces(fgr as string), fgh: hexOf(fg), bgn: stripBraces(bgr as string) + (baser ? ` over ${stripBraces(baser)}` : ''),
      bgh: hexOf(bg), r, minv: minv || '-', kind, status, reason: reason || '',
    });
    if (!ok) fail('a', `${key}: ${trunc2(r)} < ${minv}`);
  }
  say(`  ${left('pair', 26)} ${left('fg', 8)} ${left('bg', 8)} ${right('ratio', 6)}  min  result`);
  for (const w of rows) say(`  ${left(w.key, 26)} ${left(w.fgh, 8)} ${left(w.bgh, 8)} ${right(trunc2(w.r), 6)}  ${left(w.minv, 4)} ${w.status}`);
  const nText = rows.filter((w) => w.kind === 'text').length;
  const nNon = rows.filter((w) => w.kind === 'non-text').length;
  const nEx = rows.filter((w) => w.kind === 'exempt').length;
  const lowest = (kind: string): number => {
    const rs = rows.filter((w) => w.kind === kind).map((w) => w.r);
    return rs.length ? Math.min(...rs) : 0;
  };
  say(`  summary: ${nText} text pairs (lowest ${trunc2(lowest('text'))}), ${nNon} non-text pairs (lowest ${trunc2(lowest('non-text'))}), ${nEx} exempt`);
  for (const w of rows) if (w.status === 'EXEMPT') say(`  exempt ${w.key}: ${w.reason}`);
  tables.push('## Contrast pairs (measured by build_tokens.py)\n');
  tables.push('Ratios are WCAG 2.2 contrast ratios, truncated to two decimals. Translucent colours are composited first.\n');
  tables.push('| Pair | Foreground | Background | Ratio | Min | Kind | Result |');
  tables.push('|---|---|---|---|---|---|---|');
  for (const w of rows) {
    const result = w.status !== 'EXEMPT' ? w.status : `exempt: ${w.reason}`;
    tables.push(`| ${w.key} | \`${w.fgn}\` ${w.fgh} | \`${w.bgn}\` ${w.bgh} | ${trunc2(w.r)} | ${w.minv} | ${w.kind} | ${result} |`);
  }
  tables.push('');

  // "#106CF7 is never text" and the fixed brand colours
  const colours = mapAt(tree, 'colors');
  for (const k of colours.keys()) {
    if ((k.startsWith('text') || k.endsWith('-text')) && T.get(`colors.${k}`).toUpperCase() === '#4F46E5') {
      fail('g', `colors.${k} is #4F46E5, which is never a text colour`);
    }
  }
  const fixed: [string, string][] = [['accent', '#4F46E5'], ['focus-ring', '#4F46E5'], ['on-accent', '#FFFFFF'], ['text', '#101828'], ['bg-canvas', '#FFFFFF']];
  for (const [k, v] of fixed) if (T.get(`colors.${k}`).toUpperCase() !== v) fail('g', `colors.${k} must be ${v} (11 §2)`);

  // ================================================================ (b) nesting
  say('\n(b) Nesting (r_inner = r_outer - inset, floor 2 px; rings: r + offset)');
  const radiusScale = new Map<number, string>();
  for (const [k, v] of mapAt(tree, 'rounded')) if (fullRef(v) === null) radiusScale.set(px(v as string), k);
  const borderW = px(T.get('sizes.border'));
  say(`  ${left('pair', 24)} ${left('mode', 10)} ${right('r_outer', 7)} ${right('inset', 6)} ${right('result', 7)}  token`);
  tables.push('## Nesting (concentric radii)\n');
  tables.push('| Pair | Mode | Container radius | Inset | Result | Lands on |');
  tables.push('|---|---|---|---|---|---|');
  let userExample = false;
  for (const [key, e] of group(tree, 'nesting')) {
    const R = px(T.resolve(field(e, 'container')));
    const ins = px(T.resolve(field(e, 'inset')));
    const mode = field(e, 'mode');
    const exp = e instanceof Map && typeof e.get('expect') === 'string' ? (e.get('expect') as string) : 'none';
    const expPx = exp !== 'none' ? px(T.resolve(exp)) : null;
    const full = R >= 9999;
    let result: number | null;
    if (mode === 'concentric') {
      if (ins >= R) {
        fail('b', `${key}: inset ${fmtPx(ins)} >= r_outer ${fmtPx(R)}, so the child keeps its own radius (use mode own)`);
        continue;
      }
      result = full ? R : Math.max(2.0, R - ins);
    } else if (mode === 'own') {
      if (ins < R) {
        fail('b', `${key}: inset ${fmtPx(ins)} < r_outer ${fmtPx(R)}, so the concentric rule applies`);
        continue;
      }
      result = expPx;
    } else if (mode === 'clip') {
      if (ins !== borderW) {
        fail('b', `${key}: clip is only for flush children (inset = border width ${fmtPx(borderW)})`);
        continue;
      }
      result = null;
    } else if (mode === 'ring-out') {
      result = full ? R : R + ins;
    } else if (mode === 'ring-in') {
      result = full ? R : Math.max(0.0, R - ins);
    } else {
      fail('b', `${key}: unknown mode ${mode}`);
      continue;
    }
    if (mode !== 'clip') {
      if (result === null || !radiusScale.has(result)) fail('b', `${key}: ${fmtPx(result as number)} px is not a radius token`);
      else if (expPx !== result) fail('b', `${key}: gives ${fmtPx(result)}, expected ${fmtPx(expPx as number)}`);
    }
    let token =
      mode === 'clip'
        ? "none: the container clips (overflow), so the browser's inner radius r - border applies"
        : `--radius-${(result !== null ? radiusScale.get(result) : undefined) ?? '?'}`;
    if (mode === 'own') token = `own radius ${stripBraces(exp)} (inset >= r_outer)`;
    if (R === 12 && ins === 4 && result === 8 && mode === 'concentric') userExample = true;
    const shown = result !== null ? fmtPx(result) : '-';
    say(`  ${left(key, 24)} ${left(mode, 10)} ${right(fmtPx(R), 7)} ${right(fmtPx(ins), 6)} ${right(shown, 7)}  ${token}`);
    tables.push(`| ${key} | ${mode} | ${fmtPx(R)} | ${fmtPx(ins)} | ${shown} | ${token} |`);
  }
  tables.push('');
  if (userExample) say("  ok: the user's example (outer 12, inset 4 -> 8) is in the table and lands on --radius-8");
  else fail('b', "the user's example (outer 12, inset 4 -> 8) is missing");

  // ================================================================ (c) control heights
  say('\n(c) Control heights: content (line-height, chip or control) + 2 x padding-block + borders x border = size');
  tables.push('## Control heights\n');
  tables.push('| Box | Content | Padding-block (token) | Borders | Height | Equation |');
  tables.push('|---|---|---|---|---|---|');
  const targetMin = px(T.get('sizes.target-min'));
  for (const [key, c] of group(tree, 'controls')) {
    const h = px(T.resolve(field(c, 'height')));
    const lh = px(T.resolve(field(c, 'content')));
    const pb = px(T.resolve(field(c, 'paddingBlock')));
    const bw = px(T.resolve(field(c, 'border')));
    const nb = Number.parseInt(c instanceof Map && typeof c.get('borders') === 'string' ? (c.get('borders') as string) : '2', 10);
    const total = lh + 2 * pb + nb * bw;
    const eq = `${fmtPx(lh)} + 2 x ${fmtPx(pb)} + ${nb} x ${fmtPx(bw)} = ${fmtPx(total)}`;
    const ok = Math.abs(total - h) < 1e-9;
    say(`  ${left(key, 14)} ${left(eq, 28)} ${ok ? '=' : '!='} ${fmtPx(h)}  ${ok ? 'PASS' : 'FAIL'}`);
    tables.push(`| ${key} | ${fmtPx(lh)} | ${fmtPx(pb)} (\`--size-${key}-padding-block\`) | ${nb} x ${fmtPx(bw)} | ${fmtPx(h)} | ${eq} |`);
    if (!ok) fail('c', `${key}: ${eq}, but the size is ${fmtPx(h)}`);
    if (h < targetMin) fail('c', `${key}: ${fmtPx(h)} is below the 24 px target minimum`);
  }
  tables.push('');

  // the emitted CSS in base and touch contexts
  const ctxVals = (ctx: string): Map<string, string> => {
    const vals = new Map(cssvals);
    for (const [name, , r] of media.get(ctx) ?? []) vals.set(name, r);
    return vals;
  };
  const val = (vals: Map<string, string>, name: string): string => {
    const v = vals.get(name);
    if (v === undefined) throw new KeyError(name);
    return v;
  };
  for (const ctx of ['base', 'touch']) {
    const vals = ctx !== 'base' ? ctxVals(ctx) : new Map(cssvals);
    for (const s of ['sm', 'md', 'lg']) {
      const h = px(val(vals, `--size-control-${s}`));
      const lh = px(val(vals, '--text-control-lh'));
      const pb = px(val(vals, `--size-control-${s}-padding-block`));
      const bw = px(val(vals, '--size-border'));
      const total = lh + 2 * pb + 2 * bw;
      const ok = Math.abs(total - h) < 1e-9;
      say(`  css ${left(ctx, 5)} --size-control-${s}: ${fmtPx(lh)} + 2 x ${fmtPx(pb)} + 2 x ${fmtPx(bw)} = ${fmtPx(total)} vs ${fmtPx(h)}  ${ok ? 'PASS' : 'FAIL'}`);
      if (!ok) fail('c', `emitted CSS (${ctx}): --size-control-${s} does not add up`);
      if (ctx === 'touch' && h < px(val(vals, '--size-control-touch'))) fail('c', `touch: --size-control-${s} is below --size-control-touch`);
      const flh = px(val(vals, '--text-field-lh'));
      const fpb = px(val(vals, `--size-field-${s}-padding-block`));
      const ftotal = flh + 2 * fpb + 2 * bw;
      const fok = Math.abs(ftotal - h) < 1e-9;
      say(`  css ${left(ctx, 5)} --size-field-${s}: ${fmtPx(flh)} + 2 x ${fmtPx(fpb)} + 2 x ${fmtPx(bw)} = ${fmtPx(ftotal)} vs ${fmtPx(h)}  ${fok ? 'PASS' : 'FAIL'}`);
      if (!fok) fail('c', `emitted CSS (${ctx}): --size-field-${s} does not add up`);
    }
    if (vals.has('--size-header-padding-block')) {
      const h = px(val(vals, '--layout-header-height'));
      const inner = px(val(vals, '--size-control-md'));
      const pb = px(val(vals, '--size-header-padding-block'));
      const ok = Math.abs(inner + 2 * pb - h) < 1e-9;
      say(`  css ${left(ctx, 5)} --layout-header-height: control ${fmtPx(inner)} + 2 x ${fmtPx(pb)} = ${fmtPx(inner + 2 * pb)} vs ${fmtPx(h)}  ${ok ? 'PASS' : 'FAIL'}`);
      if (!ok) fail('c', `emitted CSS (${ctx}): the header does not add up`);
    }
  }

  // ================================================================ (d) grid
  say('\n(d) Grid: multiples of 4 px; 2 px half-steps where 11 §4 allows them');
  let gridRows = 0;
  const onGrid = (where: string, value: string, halfOk = false, exempt?: string): void => {
    gridRows += 1;
    const x = px(value);
    if (exempt) return;
    if (x % 4 === 0 || (halfOk && x % 2 === 0)) return;
    fail('d', `${where} = ${fmtPx(x)} px is off the grid`);
  };
  for (const [k, v] of mapAt(tree, 'spacing')) onGrid(`spacing.${k}`, T.resolve(v as string), k.endsWith('-5'));
  for (const [k, e] of mapAt(tree, 'typography')) onGrid(`typography.${k}.lineHeight`, T.resolve(field(e, 'lineHeight')));
  const exemptSizes: Record<string, string> = { border: 'the 1 px hairline (the one exception, 11 §4)', 'accent-bar': 'the 3 px marker bar of the current item (the second exception, 11 §4)' };
  const halfSizes = new Set(['focus-ring', 'focus-ring-offset']);
  for (const [k, v] of mapAt(tree, 'sizes')) onGrid(`sizes.${k}`, v as string, halfSizes.has(k), Object.hasOwn(exemptSizes, k) ? exemptSizes[k] : undefined);
  for (const [k, v] of mapAt(tree, 'layout')) onGrid(`layout.${k}`, v as string);
  for (const [k, v] of mapAt(tree, 'breakpoints')) onGrid(`breakpoints.${k}`, v as string);
  say(`  checked ${gridRows} values; exempt: sizes.border (1 px hairline); half-steps allowed: spacing 0-5 and 1-5, focus ring 2 px`);
  say('  not checked by design: controls.*.paddingBlock (declared, then proven by (c)); icon strokes; font sizes');

  // ================================================================ (e) components
  say('\n(e) Components reference existing tokens only');
  const allowedWords = new Set(['calc', 'transparent', 'none', 'solid', '-', '+', '(', ')']);
  let nCompRefs = 0;
  const components = group(tree, 'components');
  for (const [comp, props] of components) {
    if (!(props instanceof Map)) continue;
    for (const [prop, raw] of props) {
      if (typeof raw !== 'string') continue;
      const refs = [...raw.matchAll(refAll())].map((m) => m[1] as string);
      nCompRefs += refs.length;
      for (const r of refs) {
        if (['components', 'contrast_pairs', 'nesting', 'ladder', 'media', 'derivations'].includes(r.split('.')[0] as string)) {
          fail('e', `components.${comp}.${prop}: references ${r}, which is not a token`);
        }
      }
      const rest = raw.replace(refAll(), ' ').replaceAll('(', ' ( ').replaceAll(')', ' ) ');
      for (const word of rest.split(/\s+/).filter(Boolean)) {
        if (!allowedWords.has(word)) fail('e', `components.${comp}.${prop}: raw value ${pyRepr(word)}; use a token`);
      }
    }
  }
  say(FAILURES.some((f) => f.startsWith('[e]')) ? '  failures above' : `  ok: ${components.size} components, ${nCompRefs} references, no raw values`);

  // ================================================================ (f) ladder
  say('\n(f) Spacing ladder: inside a group < between groups < container padding');
  tables.push('## Spacing ladder\n');
  tables.push('| Container | Steps (px) | Result |');
  tables.push('|---|---|---|');
  for (const [key, raw] of group(tree, 'ladder')) {
    const steps = (raw as string).split('<').map((p) => px(T.resolve(pyStrip(p))));
    const ok = steps.every((a, i) => i === steps.length - 1 || a < (steps[i + 1] as number));
    const shown = steps.map(fmtPx).join(' < ');
    say(`  ${left(key, 12)} ${left(shown, 22)} ${ok ? 'PASS' : 'FAIL'}`);
    tables.push(`| ${key} | ${shown} | ${ok ? 'PASS' : 'FAIL'} |`);
    if (!ok) fail('f', `ladder.${key} is not strictly increasing`);
  }
  tables.push('');

  // ================================================================ (g) baseline, derivations, primitives
  say('\n(g) Baseline conformance, derivations and primitive use');
  const baseline: [string, [string, number][]][] = [
    ['spacing', [['0', 0], ['0-5', 2], ['1', 4], ['1-5', 6], ['2', 8], ['3', 12], ['4', 16], ['5', 20], ['6', 24], ['8', 32], ['10', 40], ['12', 48], ['16', 64]]],
    // 28: the closed sidebar's pill, by the owner's rule of 13 Dec (ui-standards 3.7d: its 40 round buttons' 20 + 8 of padding)
    ['rounded', [['0', 0], ['2', 2], ['4', 4], ['6', 6], ['8', 8], ['10', 10], ['12', 12], ['14', 14], ['16', 16], ['20', 20], ['28', 28], ['full', 9999]]],
  ];
  for (const [g, exp] of baseline) {
    const got = new Map<string, number>();
    for (const [k, v] of mapAt(tree, g)) if (fullRef(v) === null) got.set(k, px(v as string));
    const same = got.size === exp.length && exp.every(([k, v]) => got.get(k) === v);
    if (!same) fail('g', `${g} scale differs from the baseline in 11`);
  }
  const semR: [string, number][] = [['control', 10], ['checkbox', 4], ['chip', 9999], ['card', 16], ['popover', 12], ['dialog', 20]];
  for (const [k, v] of semR) if (px(T.get(`rounded.${k}`)) !== v) fail('g', `rounded.${k} must be ${v}`);
  for (const [k, v] of [['control-sm', 32], ['control-md', 36], ['control-lg', 40], ['control-touch', 44]] as const) {
    if (px(T.get(`sizes.${k}`)) !== v) fail('g', `sizes.${k} must be ${v}`);
  }
  const typography = mapAt(tree, 'typography');
  const typeScale: [string, number, number][] = [['xs', 12, 16], ['sm', 13, 20], ['ui', 14, 20], ['body', 16, 24], ['lg', 18, 28], ['xl', 20, 28], ['2xl', 24, 32], ['3xl', 28, 36], ['4xl', 36, 40]];
  for (const [k, s, l] of typeScale) {
    const e = typography.get(k);
    if (e === undefined) throw new KeyError(k);
    if (px(T.resolve(field(e, 'fontSize'))) !== s || px(T.resolve(field(e, 'lineHeight'))) !== l) fail('g', `typography.${k} must be ${s}/${l}`);
  }
  for (const [k, e] of typography) {
    const w = T.resolve(field(e, 'fontWeight'));
    if (w !== '400' && w !== '500') fail('g', `typography.${k}: weight must be 400 or 500 (one regular weight; medium for the few labels and figures that must stand out)`);
  }
  // popover above dialog: AG-00's decision of 5 Dec 2026 (11 §7.3 still lists popover 30, dialog 40)
  for (const [k, v] of [['base', '0'], ['sticky', '10'], ['banner', '20'], ['dialog', '30'], ['popover', '40'], ['skiplink', '50']]) {
    if (T.get(`z.${k}`) !== v) fail('g', `z.${k} must be ${v}`);
  }
  for (const [k, v] of [['fast', '120ms'], ['base', '160ms'], ['slow', '200ms'], ['ease', 'cubic-bezier(0.2, 0, 0, 1)'], ['ease-exit', 'cubic-bezier(0.4, 0, 1, 1)']]) {
    if (T.get(`motion.${k}`) !== v) fail('g', `motion.${k} must be ${v}`);
  }
  const shadows: [string, string][] = [
    ['shadow-0', 'none'], ['shadow-1', '0 1px 2px rgba(16, 24, 40, 0.04), 0 4px 12px -2px rgba(16, 24, 40, 0.04)'], ['shadow-2', '0 12px 32px -4px rgba(16, 24, 40, 0.12), 0 2px 6px rgba(16, 24, 40, 0.04)'], ['shadow-3', '0 24px 56px -8px rgba(16, 24, 40, 0.18), 0 4px 12px rgba(16, 24, 40, 0.06)'],
  ];
  for (const [k, v] of shadows) if (T.get(`elevation.${k}`) !== v) fail('g', `elevation.${k} must be ${v}`);
  if (bp.get('sm') !== 600 || bp.get('lg') !== 1024) fail('g', 'breakpoints must be 600 and 1024 (09 §10.5)');
  for (const k of ['header-height', 'side-panel-width', 'content-max', 'gutter']) {
    if (!mapAt(tree, 'layout').has(k)) fail('g', `layout.${k} is a required layout name (11 §8)`);
  }
  if (T.get('shape.corner') !== 'round') fail('g', 'shape.corner must be round in v1');
  for (const k of ['motion-fast', 'motion-base', 'motion-slow']) {
    if (!(media.get('reduced-motion') ?? []).some(([n, , v]) => n === `--${k}` && v === '0ms')) fail('g', `reduced motion must set --${k} to 0ms`);
  }
  // derivations
  tables.push('## Colour derivations\n');
  tables.push('| Primitive | Declared | Derivation (CSS) | Computed |');
  tables.push('|---|---|---|---|');
  for (const [k, raw] of group(tree, 'derivations')) {
    const m = typeof raw === 'string' ? /^\s*(\{[^}]+\})\s+(\d+(?:\.\d+)?)%\s+(\{[^}]+\})\s*$/.exec(raw) : null;
    if (!m) {
      fail('g', `derivations.${k}: cannot read ${pyRepr(String(raw))}`);
      continue;
    }
    const a = parseColour(T.resolve(m[1] as string));
    const b = parseColour(T.resolve(m[3] as string));
    const got = hexOf(mix(a, Number(m[2]) / 100, b));
    const decl = T.get(`colors.${k}`).toUpperCase();
    const ok = got === decl;
    say(`  ${left(k, 10)} declared ${decl}, color-mix(in srgb, ${hexOf(a)} ${m[2]}%, ${hexOf(b)}) = ${got}  ${ok ? 'PASS' : 'FAIL'}`);
    tables.push(`| \`--${k}\` | ${decl} | \`color-mix(in srgb, ${hexOf(a)} ${m[2]}%, ${hexOf(b)})\` | ${got} |`);
    if (!ok) fail('g', `derivations.${k}: declared ${decl}, computed ${got}`);
  }
  tables.push('');
  // primitives: hex literals, each used by a semantic token; semantic tokens reference primitives
  const used = new Set<string>();
  for (const [k, v] of colours) {
    if (typeof v !== 'string') continue;
    if (PRIMITIVE_RE.test(k)) {
      if (!/^#[0-9A-F]{6}$/.test(v)) fail('g', `colors.${k}: a primitive must be an upper-case hex literal`);
    } else {
      const r = fullRef(v);
      if (r) {
        const last = r.split('.').pop() as string;
        if (!PRIMITIVE_RE.test(last)) fail('g', `colors.${k}: semantic colours reference primitives, not other semantic tokens`);
        used.add(last);
      } else if (!/^rgba\(16, 24, 40, 0?\.\d+\)$/.test(v)) {
        fail('g', `colors.${k}: raw value; reference a primitive (or use ink rgba for overlays)`);
      }
    }
  }
  for (const k of colours.keys()) {
    if (PRIMITIVE_RE.test(k) && !used.has(k)) fail('g', `colors.${k} is not used by any semantic token (include only steps actually used)`);
  }
  const nPrim = [...colours.keys()].filter((k) => PRIMITIVE_RE.test(k)).length;
  say(`  primitives: ${nPrim}, all used; semantic colours: ${colours.size - nPrim}`);
  if (!FAILURES.some((f) => f.startsWith('[g]'))) {
    // The Python reference's wording, typo included, so the two reports stay byte-identical.
    say('  ok: scales, semantic radii, control sizes, type scale, weights, z, motion, shadows, breakpoints and layout names match the baselact');
  }

  // ================================================================ tables.md
  if (tablesDir) {
    const comment = (p: Path): string => comments.get(pathKey(p)) ?? '';
    const md = ['# Token tables (generated by build_tokens.py from DESIGN.md; do not edit by hand)\n'];
    md.push('## Colour primitives\n');
    md.push('| Token | Value | Source |');
    md.push('|---|---|---|');
    for (const [k, v] of colours) if (PRIMITIVE_RE.test(k)) md.push(`| \`--${k}\` | ${v as string} | ${comment(['colors', k])} |`);
    md.push('\n## Semantic colours\n');
    md.push('| Token | References | Value |');
    md.push('|---|---|---|');
    for (const [k, v] of colours) {
      if (PRIMITIVE_RE.test(k)) continue;
      const r = fullRef(v);
      md.push(`| \`--color-${k}\` | ${r ? `\`--${r.split('.').pop()}\`` : '-'} | ${T.get(`colors.${k}`)} |`);
    }
    md.push('\n## Font\n');
    md.push('| Token | Value |');
    md.push('|---|---|');
    for (const [k, v] of mapAt(tree, 'font')) md.push(`| \`--font-${k}\` | \`${v as string}\` |`);
    md.push('\n## Corner shape\n');
    md.push('| Token | Value | Note |');
    md.push('|---|---|---|');
    md.push(`| \`--corner-shape\` | ${T.get('shape.corner')} | squircle switch: ${T.get('shape.squircle-when-supported')} (D93) |`);
    md.push('\n## Typography\n');
    md.push('| Style | Custom properties | Family | Size / line-height | Weight | Tracking |');
    md.push('|---|---|---|---|---|---|');
    for (const [k, e] of typography) {
      const fam = T.resolve(field(e, 'fontFamily')) === T.get('font.mono') ? 'mono' : 'sans';
      const extra = e instanceof Map && e.has('fontVariantNumeric') ? ', tabular' : '';
      md.push(
        `| ${k} | \`--text-${k}\`, \`-lh\`, \`-weight\`, \`-tracking\`, \`-family\` | ${fam}${extra} | ${fmtPx(px(T.resolve(field(e, 'fontSize'))))}/${fmtPx(px(T.resolve(field(e, 'lineHeight'))))} | ${T.resolve(field(e, 'fontWeight'))} | ${T.resolve(field(e, 'letterSpacing'))} |`,
      );
    }
    const groups: [string, string, string][] = [
      ['Spacing', 'spacing', '--space-'], ['Radius', 'rounded', '--radius-'], ['Sizes', 'sizes', '--size-'], ['Icon strokes', 'icons', '--size-icon-'],
      ['Elevation', 'elevation', '--'], ['Z-index', 'z', '--z-'], ['Motion', 'motion', '--motion-'], ['Layout', 'layout', '--layout-'], ['Breakpoints', 'breakpoints', '--breakpoint-'],
    ];
    for (const [title, g, prefix] of groups) {
      md.push(`\n## ${title}\n`);
      md.push('| Token | Value | Note |');
      md.push('|---|---|---|');
      for (const [k, v] of mapAt(tree, g)) {
        const r = fullRef(v);
        const shown = r ? `\`var(${cssName(r.split('.')) ?? 'None'})\` = ${T.get(`${g}.${k}`)}` : (v as string);
        md.push(`| \`${prefix}${k}\` | ${shown} | ${comment([g, k])} |`);
      }
    }
    md.push('\n## Media overrides\n');
    md.push('| Context | Query | Token | Value |');
    md.push('|---|---|---|---|');
    for (const [ctx, items] of media) for (const [name, value, r] of items) md.push(`| ${ctx} | \`${mediaQueries[ctx]}\` | \`${name}\` | \`${value}\` (${r}) |`);
    md.push('');
    md.push(...tables);
    const tpath = `${tablesDir.replace(/\/+$/, '')}/tables.md`;
    writeFileSync(tpath, `${md.join('\n')}\n`, 'utf8');
    say(`\n  wrote ${tpath}`);
  }

  return finish(FAILURES.length ? 1 : 0);
}

function finish(code: number): number {
  say(`\n${'='.repeat(78)}`);
  if (FAILURES.length) {
    say(`FAILED: ${FAILURES.length} problem(s)`);
    for (const f of FAILURES) say(`  ${f}`);
  } else {
    say('ALL CHECKS PASSED: (a) contrast, (b) nesting, (c) control heights, (d) grid, (e) components, (f) ladder, (g) baseline');
  }
  return code;
}

// exitCode rather than process.exit(), so a piped report is flushed in full.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
