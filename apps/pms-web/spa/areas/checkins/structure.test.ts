// @vitest-environment node
// Check-ins' structure, checked from its source: what the area imports, what its eager route files pull in, how big a
// component is, and that no part writes its own styles or interactive elements. These are the rules a reviewer would
// check by reading; here a change that breaks one fails a test.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = dirname(fileURLToPath(import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

const FILES = sources(ROOT);
const COMPONENTS = FILES.filter((file) => file.endsWith('.tsx'));
const read = (path: string): string => readFileSync(path, 'utf8');
const rel = (path: string): string => relative(ROOT, path);

/** The static relative imports of a file (an `import()` is a chunk of its own), resolved to paths. */
function importsOf(path: string): string[] {
  const found = [...read(path).matchAll(/(?:from|^import)\s+'(\.[^']*)'/gm)].map((match) => match[1] as string);
  return found.map((spec) => resolve(dirname(path), spec));
}

describe('Check-ins: its own chunk', () => {
  const ALLOWED_OUTSIDE = [/\/spa\/shared\//, /\/spa\/areas\/_kit\//, /\/spa\/format\.ts$/, /\/spa\/apiClient\.ts$/, /\/spa\/routing\//];

  it("imports no other area's code, only shared/, _kit/ and the app's own helpers", () => {
    const outside = FILES.flatMap((file) => importsOf(file).filter((target) => !target.startsWith(`${ROOT}/`)).map((target) => ({ file: rel(file), target })));
    expect(outside.filter(({ target }) => !ALLOWED_OUTSIDE.some((allowed) => allowed.test(target)))).toEqual([]);
  });

  it('keeps the eager route files light: area.ts reaches only the route facts, the queries, the skeleton and the words', () => {
    const seen = new Set<string>();
    const walk = (path: string): void => {
      const file = FILES.find((candidate) => candidate.replace(/\.tsx?$/, '') === path.replace(/\.(tsx?|css)$/, '') && !candidate.endsWith('.css'));
      if (file === undefined || seen.has(file)) return;
      seen.add(file);
      importsOf(file).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    };
    importsOf(join(ROOT, 'area.ts')).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    const eager = [...seen].map(rel).sort();
    // the two screens and the drawers are reached by `import()`: nothing eager may pull them in
    expect(eager.filter((file) => /^(start|record|drawer|amend|editor|fields|components)\//.test(file))).toEqual([]);
    expect(eager).toEqual(['copy.ts', 'queries.ts', 'route.ts', 'skeleton.tsx']);
  });
});

describe('Check-ins: components', () => {
  it('loads the two drawers by import() from the shared door the pages keep, a chunk of their own, and nothing imports them statically', () => {
    const door = read(resolve(ROOT, '../../shared/CheckinOverlays.tsx'));
    expect(door).toContain("import('../areas/checkins/drawer/WriteDrawer.tsx')");
    expect(door).toContain("import('../areas/checkins/drawer/AmendDrawer.tsx')");
    for (const file of FILES) expect(importsOf(file).map(rel), rel(file)).not.toEqual(expect.arrayContaining(['drawer/WriteDrawer.tsx']));
    for (const file of FILES) expect(importsOf(file).map(rel), rel(file)).not.toEqual(expect.arrayContaining(['drawer/AmendDrawer.tsx']));
  });

  it('draws writing and amending in a Drawer that fills with a FormShell in its drawer layout, and no page of its own', () => {
    for (const name of ['WriteDrawer', 'AmendDrawer']) expect(read(join(ROOT, `drawer/${name}.tsx`)), name).toMatch(/<Drawer\b[^>]*\bfill\b/);
    for (const name of ['WriteForm', 'AmendForm']) expect(read(join(ROOT, `drawer/${name}.tsx`)), name).toMatch(/<FormShell[\s\S]*?layout="drawer"/);
    expect(FILES.map(rel).filter((file) => /^(editor\/Editor\.tsx|amend\/AmendPage)/.test(file))).toEqual([]);
  });

  it('has no component of more than 150 lines', () => {
    const long = COMPONENTS.map((file) => [rel(file), read(file).split('\n').length] as const).filter(([, lines]) => lines > 150);
    expect(long).toEqual([]);
  });

  it('writes no style attribute and no click handler on a plain element, and draws no interactive element of its own', () => {
    for (const file of COMPONENTS) {
      const code = read(file);
      expect(code, `${rel(file)}: inline style`).not.toMatch(/\bstyle=\{/);
      expect(code, `${rel(file)}: onClick`).not.toMatch(/\bonClick=/);
      expect(code, `${rel(file)}: raw interactive element`).not.toMatch(/<(button|a|input|select|textarea|table)[\s>]/);
    }
  });

  it('keeps its words in copy.ts: no sentence in a component', () => {
    for (const file of COMPONENTS) {
      // text between tags that has a letter in it, outside braces: a sentence written inline
      const inline = [...read(file).matchAll(/>([^<>{}\n]*[A-Za-z]{3,}[^<>{}\n]*)</g)].map((match) => match[1]);
      expect(inline, `${rel(file)}: inline text`).toEqual([]);
    }
  });

  it('reads and writes through queries.ts: no component or hook calls the API', () => {
    for (const file of FILES.filter((candidate) => candidate !== join(ROOT, 'queries.ts'))) expect(read(file), rel(file)).not.toMatch(/\bapi\.request\(/);
  });
});

describe('Check-ins: spacing', () => {
  it('pads a new action item 20 like every card, and keeps two of them 20 apart (the group 12 and 8 more)', () => {
    const css = read(join(ROOT, 'fields', 'fields.module.css'));
    expect(css).toMatch(/\.newItem \{[^}]*padding: var\(--space-5\);/);
    expect(css).toMatch(/\.newItem \+ \.newItem \{[^}]*margin-block-start: var\(--space-2\);/);
  });

  it("keeps a question's heading 16 above its fields, whether it is a section's h2 or a fieldset's legend (drawn outside the grid's gap)", () => {
    const css = read(join(ROOT, 'fields', 'fields.module.css'));
    expect(css).toMatch(/\.group > h2 \{[^}]*margin-block-end: var\(--space-1\);/);
    expect(css).toMatch(/\.group > legend \{[^}]*padding-block-end: var\(--space-4\);/);
  });
});
