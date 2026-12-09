// @vitest-environment node
// Insights' structure, checked from its source: what the area imports, what its eager route files pull in, how big a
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

describe('Insights: its own chunk', () => {
  const ALLOWED_OUTSIDE = [/\/spa\/shared\//, /\/spa\/areas\/_kit\//, /\/spa\/format\.ts$/, /\/spa\/apiClient\.ts$/, /\/spa\/routing\//];

  it("imports no other area's code, only shared/, _kit/ and the app's own helpers", () => {
    const outside = FILES.flatMap((file) => importsOf(file).filter((target) => !target.startsWith(`${ROOT}/`)).map((target) => ({ file: rel(file), target })));
    const stray = outside.filter(({ target }) => !ALLOWED_OUTSIDE.some((allowed) => allowed.test(target)));
    expect(stray).toEqual([]);
  });

  it('keeps the eager route files light: area.ts reaches the route facts, the queries, the skeleton and the boxes it draws, and no cell, drawer, sort or CSV', () => {
    const seen = new Set<string>();
    const walk = (path: string): void => {
      const file = FILES.find((candidate) => candidate.replace(/\.tsx?$/, '') === path.replace(/\.(tsx?|css)$/, '') && !candidate.endsWith('.css'));
      if (file === undefined || seen.has(file)) return;
      seen.add(file);
      importsOf(file).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    };
    importsOf(join(ROOT, 'area.ts')).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    const eager = [...seen].map(rel).sort();
    // the lazy page, the People tab and the drawers are imported with `import()`, which the walk does not follow
    expect(eager.filter((file) => /^(drawers\/|csv\.ts|sort\.ts|lazy\.ts|pages\.tsx|components\/people\/(columns|PeopleTab|PersonCell))/.test(file))).toEqual([]);
    expect(eager).toMatchInlineSnapshot(`
      [
        "components/Muted.tsx",
        "components/ScopeBar.tsx",
        "components/Stack.tsx",
        "components/filters/InsightsFilters.tsx",
        "components/overview/Attention.tsx",
        "components/overview/FeedbackCard.tsx",
        "components/overview/Ghost.tsx",
        "components/overview/GoalsCard.tsx",
        "components/overview/MeetingsCard.tsx",
        "components/overview/OverviewBody.tsx",
        "components/overview/ReviewsCard.tsx",
        "components/overview/SeePeople.tsx",
        "components/overview/Tiles.tsx",
        "components/overview/motion.ts",
        "components/overview/props.ts",
        "components/overview/weeks.ts",
        "components/people/PeopleLoading.tsx",
        "components/people/columnSpecs.ts",
        "copy.ts",
        "figures.ts",
        "format.ts",
        "queries.ts",
        "search.ts",
        "skeleton.tsx",
        "tabs.ts",
      ]
    `);
  });
});

describe('Insights: components', () => {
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
