// @vitest-environment node
// The people area's structure, checked from its source: what the area imports, what its eager route files pull in, what
// is split into chunks of its own, how big a component is, where requests are made, and that no part writes its own
// styles or interactive elements. These are the rules a reviewer would check by reading; here a change that breaks one
// fails a test.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = dirname(fileURLToPath(import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name) && name !== 'fixtures.ts' ? [path] : [];
  });
}

const FILES = sources(ROOT);
const COMPONENTS = FILES.filter((file) => file.endsWith('.tsx'));
const read = (path: string): string => readFileSync(path, 'utf8');
const rel = (path: string): string => relative(ROOT, path);
/** The code without its comments, whose words (and `<h1>`s) are not the screen's. */
const codeOf = (path: string): string => read(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** The markup alone: every `{expression}` removed, innermost first, so a `>` or a string inside one is not taken for text. */
function markupOf(path: string): string {
  let code = codeOf(path);
  for (let before = ''; before !== code; ) {
    before = code;
    code = code.replace(/\{[^{}]*\}/g, '');
  }
  return code.replace(/(?<=\w)<[A-Z]\w*>/g, ''); // a type argument (`Select<Option>`), not a tag
}

/** The static relative imports of a file (an `import()` is a chunk of its own), resolved to paths. */
function importsOf(path: string): string[] {
  const found = [...read(path).matchAll(/(?:from|^import)\s+'(\.[^']*)'/gm)].map((match) => match[1] as string);
  return found.map((spec) => resolve(dirname(path), spec));
}

/** Every file of the area reached from `entries` by static imports. */
function reachable(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const walk = (path: string): void => {
    const file = FILES.find((candidate) => candidate.replace(/\.tsx?$/, '') === path.replace(/\.(tsx?|css)$/, '') && !candidate.endsWith('.css'));
    if (file === undefined || seen.has(file)) return;
    seen.add(file);
    importsOf(file).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
  };
  entries.filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
  return [...seen].map(rel).sort();
}

describe('People: its own chunk', () => {
  const ALLOWED_OUTSIDE = [/\/spa\/shared\//, /\/spa\/areas\/_kit\//, /\/spa\/format\.ts$/, /\/spa\/apiClient\.ts$/, /\/spa\/routing\//];

  it("imports no other area's code, only shared/, _kit/ and the app's own helpers", () => {
    const outside = FILES.flatMap((file) => importsOf(file).filter((target) => !target.startsWith(`${ROOT}/`)).map((target) => ({ file: rel(file), target })));
    expect(outside.filter(({ target }) => !ALLOWED_OUTSIDE.some((allowed) => allowed.test(target)))).toEqual([]);
  });

  it('keeps the eager route files light: area.ts reaches only the route facts, the queries, the skeleton and what the skeleton draws', () => {
    const eager = reachable(importsOf(join(ROOT, 'area.ts')));
    // the lazy page is imported with `import()`, which the walk does not follow: nothing else may pull it in
    expect(eager.filter((file) => /^(bulk|forms|departments|actions|list)\//.test(file) || file === 'pages.tsx' || file === 'mutations.ts' || file === 'lazy.ts')).toEqual([]);
    expect(eager).toEqual([
      'components/FilterBar.tsx',
      'components/ListSkeleton.tsx',
      'components/StateChips.tsx',
      'components/TableCard.tsx',
      'components/Tiles.tsx',
      'components/useSearchText.ts',
      'components/viewTabs.ts',
      'copy.ts',
      // the Keka mismatch words the copy is built with
      'kekaMismatchWords.ts',
      'model.ts',
      'person/PersonBodySkeleton.tsx',
      'person/summaryColumns.tsx',
      'queries.ts',
      'skeleton.tsx',
      'tree/OrgTreeSkeleton.tsx',
    ]);
  });

  it('leaves everything an admin alone uses, and the bulk parser, out of the first chunk: each is behind lazy.ts', () => {
    const first = reachable([resolve(ROOT, 'pages.tsx')]);
    const lazy = read(join(ROOT, 'lazy.ts'));
    for (const part of ['list/AdminView.tsx', 'departments/DepartmentsView.tsx', 'departments/DepartmentDialog.tsx', 'forms/AddPersonDrawer.tsx', 'forms/EditPersonDrawer.tsx', 'bulk/BulkDrawer.tsx', 'person/PersonDrawer.tsx']) {
      expect(lazy, `${part} is imported lazily`).toContain(`import('./${part}')`);
      expect(first, `${part} is not in the first chunk`).not.toContain(part);
    }
    expect(first.filter((file) => file.startsWith('bulk/') || file.startsWith('forms/') || file.startsWith('departments/'))).toEqual([]);
  });
});

describe('People: components', () => {
  it('has no component of more than 150 lines', () => {
    const long = COMPONENTS.map((file) => [rel(file), read(file).split('\n').length] as const).filter(([, lines]) => lines > 150);
    expect(long).toEqual([]);
  });

  it('writes no style attribute and no click handler on a plain element, and draws no interactive element of its own', () => {
    // The one raw file input is kept to FilePicker (the kit has no file picker); a form is the form frame's alone.
    const RAW_ALLOWED: Readonly<Record<string, string>> = { 'bulk/FilePicker.tsx': 'input', 'components/frames.tsx': 'form' };
    for (const file of COMPONENTS) {
      const code = read(file);
      expect(code, `${rel(file)}: inline style`).not.toMatch(/\bstyle=\{/);
      expect(code, `${rel(file)}: onClick`).not.toMatch(/\bonClick=/);
      const raw = [...code.matchAll(/<(button|a|input|select|textarea|table|form)[\s>]/g)].map((match) => match[1]);
      expect(raw.filter((tag) => tag !== RAW_ALLOWED[rel(file)]), `${rel(file)}: raw interactive element`).toEqual([]);
    }
  });

  it('keeps its words in copy.ts: no sentence in a component', () => {
    for (const file of COMPONENTS) {
      // text between tags that has a letter in it, outside braces: a sentence written inline
      const inline = [...markupOf(file).matchAll(/>([^<>{}\n]*[A-Za-z]{3,}[^<>{}\n]*)</g)].map((match) => match[1]);
      expect(inline, `${rel(file)}: inline text`).toEqual([]);
    }
  });

  it('makes requests only in queries.ts and mutations.ts: a component or a hook of a screen never calls the API itself', () => {
    const callers = FILES.filter((file) => /\.request\(/.test(read(file))).map(rel);
    expect(callers.sort()).toEqual(['mutations.ts', 'queries.ts']);
  });

it("gives the empty states of the page's lists no heading of their own: they are the kit's EmptyCard, under the card's own <h2>", () => {
    for (const file of COMPONENTS.filter((candidate) => /^(list|departments)\//.test(rel(candidate)))) {
      expect(read(file), `${rel(file)}: an EmptyState with its own heading`).not.toMatch(/<EmptyState\b/);
    }
  });
});
