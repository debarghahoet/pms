// The nested-radius maths as code (11 §6.3, §13.3 A). Every module that hosts concentric children
// sets --nest-r and --nest-inset; resolved through tokens.css, the pair must be one of DESIGN.md's
// concentric pairs, the inner radius (outer − inset) must land on that pair's expected token, and
// the padding must absorb the border (rule S1), so the measured inset is exactly --nest-inset.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Tokens, parseYamlSubset, readFrontMatter } from './build_tokens.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..');

const cssTokens = new Map<string, string>();
for (const m of readFileSync(join(repo, 'packages/ui/src/tokens.css'), 'utf8').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
  if (m[1] && m[2] && !cssTokens.has(m[1])) cssTokens.set(m[1], m[2].trim()); // the first, base definition

function px(value: string, seen: string[] = []): number {
  const v = value.trim();
  const ref = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
  if (ref) {
    const next = cssTokens.get(ref);
    if (next === undefined || seen.includes(ref)) throw new Error(`cannot resolve ${ref}`);
    return px(next, [...seen, ref]);
  }
  const n = /^(-?\d+(?:\.\d+)?)px$/.exec(v)?.[1] ?? (v === '0' ? '0' : undefined);
  if (n === undefined) throw new Error(`not a length: ${v}`);
  return Number(n);
}

const [text, firstLine] = readFrontMatter(join(here, 'DESIGN.md'));
const yaml = parseYamlSubset(text, firstLine).root;
const tokens = new Tokens(yaml);
const nesting = yaml.get('nesting');
const PAIRS = [...(nesting instanceof Map ? nesting : new Map())]
  .filter(([, p]) => p instanceof Map && p.get('mode') === 'concentric')
  .map(([name, p]) => {
    const get = (k: string): number => px(tokens.resolve((p as Map<string, string>).get(k) ?? ''));
    return { name, outer: get('container'), inset: get('inset'), inner: get('expect') };
  });

function moduleFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'dist') return [];
    const p = join(dir, e.name);
    return e.isDirectory() ? moduleFiles(p) : e.name.endsWith('.module.css') ? [p] : [];
  });
}

const HOSTS = moduleFiles(join(repo, 'packages'))
  .map((f) => ({ file: relative(repo, f), css: readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }))
  .filter(({ css }) => /--nest-r\s*:/.test(css));

/**
 * The container's own rule: the block whose corner is var(--nest-r), or else the block that declares --nest-r (a module may set the
 * pair on its root and round a part inside it). Its corner, padding and border are what the maths is about; another rule in the same
 * module (a selection mark drawn by ::before, a part further down) is not the container.
 */
function hostRule(css: string): string {
  const corner = css.search(/border-radius\s*:\s*var\(--nest-r\)\s*;/);
  const at = corner >= 0 ? corner : css.search(/--nest-r\s*:/);
  const open = css.lastIndexOf('{', at);
  const close = css.indexOf('}', at);
  return css.slice(open + 1, close);
}

describe('nested radii (11 §6.3)', () => {
  it('reads DESIGN.md\'s concentric pairs, including the popover\'s 12, 4 → 8 (outer = inner + inset)', () => {
    expect(PAIRS).toContainEqual({ name: 'popover-menu-item', outer: 12, inset: 4, inner: 8 });
  });

  it('finds the containers (Popover at least)', () => {
    expect(HOSTS.map((h) => h.file)).toContain('packages/ui/src/Popover/Popover.module.css');
  });

  it.each(HOSTS.map((h) => [h.file, h.css]))('%s', (_file, css) => {
    const rule = hostRule(css);
    const first = (name: string, text: string): string => new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(text)?.[1]?.trim() ?? '';
    const decl = (name: string): string => first(name, rule); // the container's own corner and padding
    const outer = px(first('--nest-r', css)); // the pair, wherever the module sets it
    const inset = px(first('--nest-inset', css));
    const pair = PAIRS.find((p) => p.outer === outer && p.inset === inset);
    expect(pair, `no concentric pair in DESIGN.md for ${outer}, ${inset}`).toBeDefined();
    expect(Math.max(px('var(--radius-2)'), outer - inset)).toBe(pair?.inner);
    // the container's own corner is its pair's outer radius, and its padding makes the inset exact
    expect(decl('border-radius')).toBe('var(--nest-r)');
    const bordered = /(^|\s)border\s*:\s*var\(--size-border\)/m.test(rule);
    expect(decl('padding')).toBe(bordered ? 'calc(var(--nest-inset) - var(--size-border))' : 'var(--nest-inset)');
  });
});
