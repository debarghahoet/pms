// @vitest-environment node
// Home's structure, checked from its source: what the area imports, what its eager route files pull in, how big a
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
const read = (path: string): string => readFileSync(path, 'utf8');
const rel = (path: string): string => relative(ROOT, path);

/** The static relative imports of a file (an `import()` is a chunk of its own), resolved to files of the area or to a path outside it. */
function importsOf(path: string): string[] {
  const found = [...read(path).matchAll(/(?:from|^import)\s+'(\.[^']*)'/gm)].map((match) => match[1] as string);
  return found.map((spec) => resolve(dirname(path), spec));
}

describe('Home: its own chunk', () => {
  const ALLOWED_OUTSIDE = [/\/spa\/shared\//, /\/spa\/areas\/_kit\//, /\/spa\/format\.ts$/, /\/spa\/apiClient\.ts$/, /\/spa\/routing\//];

  it("imports no other area's code, only shared/, _kit/ and the app's own helpers", () => {
    const outside = FILES.flatMap((file) => importsOf(file).filter((target) => !target.startsWith(`${ROOT}/`)).map((target) => ({ file: rel(file), target })));
    const stray = outside.filter(({ target }) => !ALLOWED_OUTSIDE.some((allowed) => allowed.test(target)));
    expect(stray).toEqual([]);
  });

  it('keeps the eager route files light: area.ts reaches only the route facts, the queries, the skeleton and what the skeleton draws', () => {
    const seen = new Set<string>();
    const walk = (path: string): void => {
      const file = FILES.find((candidate) => candidate.replace(/\.tsx?$/, '') === path.replace(/\.(tsx?|css)$/, '') && !candidate.endsWith('.css'));
      if (file === undefined || seen.has(file)) return;
      seen.add(file);
      importsOf(file).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    };
    importsOf(join(ROOT, 'area.ts')).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    const eager = [...seen].map(rel).sort();
    // the lazy page is imported with `import()`, which the walk does not follow: nothing else may pull it in
    expect(eager.filter((file) => /^(model\.ts|components\/(cards|checklist)\/)/.test(file))).toEqual([]);
    expect(eager).toEqual(['components/attention/AttentionItem.tsx', 'components/period/PeriodControl.tsx', 'copy.ts', 'queries.ts', 'route.ts', 'skeleton.tsx']);
  });
});

describe('Home: the chart card at a narrow width', () => {
  const css = read(join(ROOT, 'components/panels/panels.module.css'));

  it("keeps the progress chart's header on one line, so its plot below keeps the room the row gives it", () => {
    expect(read(join(ROOT, 'components/panels/GoalProgressCard.tsx'))).toMatch(/cx\('motion-rise', styles\.chartCard\)/);
    // the header is the card's first child; its title block (the header's second child) may shrink to nothing, and the title fades out
    expect(css).toMatch(/\.chartCard > :first-child \{\s*flex-wrap: nowrap;/);
    expect(css).toMatch(/\.chartCard > :first-child > :nth-child\(2\) \{\s*min-inline-size: 0;/);
    // on a phone the header's icon tile leaves, so the whole title fits beside the 78 px switch and the 44 px menu (measured at 360: 126 of 129)
    expect(css).toMatch(/@media \(width < 600px\) \{\s*\.chartCard > :first-child > :first-child \{\s*display: none;/);
    expect(read(join(ROOT, 'copy.ts'))).toMatch(/title: 'Progress over time'/);
  });

  it('gives its list and panel cards three text sizes each, and its list rows 12 px meta lines', () => {
    // review cycle: the label and the value of a fact are the same size (12, the gauge caption's, so the card keeps three sizes); up next: the when line is 12
    expect(css).toMatch(/\.fact \{[^}]*font-size: var\(--text-xs\);/);
    expect(css).not.toMatch(/\.fact dd \{[^}]*font-size/);
    expect(css).toMatch(/\.personWhen \{[^}]*font-size: var\(--text-xs\);/);
    expect(read(join(ROOT, 'components/attention/attention.module.css'))).toMatch(/\.meta \{[^}]*font-size: var\(--text-xs\);/);
    expect(read(join(ROOT, 'components/text.module.css'))).toMatch(/\.meta \{[^}]*font-size: var\(--text-xs\);/);
    // a row has two inks: no urgency word at the row's end, only the glyph's colour
    expect(read(join(ROOT, 'components/attention/attention.module.css'))).not.toMatch(/\.relative/);
  });
});

describe('Home: components', () => {
  it('has no component of more than 150 lines', () => {
    const long = FILES.filter((file) => file.endsWith('.tsx')).map((file) => [rel(file), read(file).split('\n').length] as const).filter(([, lines]) => lines > 150);
    expect(long).toEqual([]);
  });

  it('writes no style attribute and no click handler on a plain element, and draws no interactive element of its own', () => {
    for (const file of FILES.filter((candidate) => candidate.endsWith('.tsx'))) {
      const code = read(file);
      expect(code, `${rel(file)}: inline style`).not.toMatch(/\bstyle=\{/);
      expect(code, `${rel(file)}: onClick`).not.toMatch(/\bonClick=/);
      expect(code, `${rel(file)}: raw interactive element`).not.toMatch(/<(button|a|input|select|textarea|table)[\s>]/);
    }
  });

  it('keeps its words in copy.ts: no sentence in a component', () => {
    for (const file of FILES.filter((candidate) => candidate.endsWith('.tsx'))) {
      // text between tags that has a letter in it, outside braces: a sentence written inline
      const inline = [...read(file).matchAll(/>([^<>{}\n]*[A-Za-z]{3,}[^<>{}\n]*)</g)].map((match) => match[1]);
      expect(inline, `${rel(file)}: inline text`).toEqual([]);
    }
  });
});
