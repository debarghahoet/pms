// @vitest-environment node
// Reviews' structure, checked from its source: what the area imports, what its eager route files pull in, how big a
// component is, and that no part writes its own styles or interactive elements. These are the rules a reviewer would check
// by reading; here a change that breaks one fails a test.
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
const TSX = FILES.filter((file) => file.endsWith('.tsx'));
const read = (path: string): string => readFileSync(path, 'utf8');
const rel = (path: string): string => relative(ROOT, path);

/** The static relative imports of a file (an `import()` is a chunk of its own), resolved to paths. */
function importsOf(path: string): string[] {
  const found = [...read(path).matchAll(/(?:from|^import)\s+'(\.[^']*)'/gm)].map((match) => match[1] as string);
  return found.map((spec) => resolve(dirname(path), spec));
}

describe('Reviews: its own chunk', () => {
  const ALLOWED_OUTSIDE = [/\/spa\/shared\//, /\/spa\/areas\/_kit\//, /\/spa\/format\.ts$/, /\/spa\/apiClient\.ts$/, /\/spa\/routing\//];

  it("imports no other area's code, only shared/, _kit/ and the app's own helpers", () => {
    const outside = FILES.flatMap((file) => importsOf(file).filter((target) => !target.startsWith(`${ROOT}/`)).map((target) => ({ file: rel(file), target })));
    expect(outside.filter(({ target }) => !ALLOWED_OUTSIDE.some((allowed) => allowed.test(target)))).toEqual([]);
  });

  it('keeps the eager route files light: area.ts reaches no screen, no form, no drawer and no write', () => {
    const seen = new Set<string>();
    const walk = (path: string): void => {
      const file = FILES.find((candidate) => candidate.replace(/\.tsx?$/, '') === path.replace(/\.(tsx?|css)$/, ''));
      if (file === undefined || seen.has(file)) return;
      seen.add(file);
      importsOf(file).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    };
    importsOf(join(ROOT, 'area.ts')).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    // the pages and the tabs are loaded with `import()`, which the walk does not follow: nothing else may pull them in
    expect([...seen].map(rel).sort()).toEqual([
      'columns.ts',
      'components/CycleToolbar.tsx',
      'components/ReviewsFrame.tsx',
      'components/layout.tsx',
      'copy.ts',
      'mine/MineTiles.tsx',
      'model.ts',
      'queries.ts',
      'skeleton.tsx',
      'skeletonAction.tsx',
      'tabs.ts',
    ]);
  });

  it('gives each admin tab and the review page a chunk of its own', () => {
    const tabs = read(join(ROOT, 'tabs.ts'));
    for (const tab of ['TeamTab', 'CyclesTab', 'CalibrationTab', 'GradesTab']) expect(tabs).toContain(`'${tab}'`);
    expect(read(join(ROOT, 'area.ts'))).toContain("import('./review/ReviewPage.tsx')");
    expect(read(join(ROOT, 'pages.tsx'))).not.toMatch(/from '\.\/(team|cycles|calibration|grades|review)\//);
  });
});

describe('Reviews: components', () => {
  it('has no component of more than 150 lines', () => {
    const long = TSX.map((file) => [rel(file), read(file).split('\n').length] as const).filter(([, lines]) => lines > 150);
    expect(long).toEqual([]);
  });

  it('writes no style attribute and no click handler on a plain element, and draws no interactive element of its own', () => {
    for (const file of TSX) {
      const code = read(file);
      expect(code, `${rel(file)}: inline style`).not.toMatch(/\bstyle=\{/);
      expect(code, `${rel(file)}: onClick`).not.toMatch(/\bonClick=/);
      expect(code, `${rel(file)}: raw interactive element`).not.toMatch(/<(button|a|input|select|textarea|table)[\s>]/);
    }
  });

  it('keeps its words in copy.ts: no sentence in a component', () => {
    for (const file of TSX) {
      // text between tags that has a letter in it, outside braces: a sentence written inline
      const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      const inline = [...code.matchAll(/(?<![=-])>([^<>{}\n=]*[A-Za-z]{3,}[^<>{}\n=]*)</g)].map((match) => match[1]);
      expect(inline, `${rel(file)}: inline text`).toEqual([]);
    }
  });

  it('calls the API only from queries.ts and mutations.ts: the screens take typed props or use their hooks', () => {
    const callers = FILES.filter((file) => /\b(api|client)\.request\(/.test(read(file))).map(rel).sort();
    expect(callers).toEqual(['mutations.ts', 'queries.ts']);
  });
});

describe('Reviews: spacing sits on the ladder', () => {
  // ui-standards 2: 4, 8, 12, 16, 20, 32. The 2, 6 and 24 gaps are not levels.
  const OFF_LADDER = /var\(--space-(0-5|1-5|6)\)/;
  it('keeps the section stack at 32 and the calibration styles free of 2 and 6 gaps', () => {
    expect(read(join(ROOT, 'components/layout.module.css'))).not.toMatch(OFF_LADDER);
    expect(read(join(ROOT, 'calibration/calibration.module.css'))).not.toMatch(OFF_LADDER);
    expect(read(join(ROOT, 'components/layout.module.css'))).toMatch(/data-gap='section'\]\s*\{\s*gap: var\(--space-8\)/);
  });
});

describe('the screens keep the round-3 rules', () => {
  const cell = read(join(ROOT, 'calibration/calibration.module.css'));

  it('gives every 9-box cell, empty or not, the same stronger border of its zone', () => {
    expect(cell).not.toMatch(/zone-[a-z]+-empty-border/);
    expect(cell).not.toMatch(/\.cellName \{[^}]*(overflow: hidden|white-space: nowrap)/);
  });

  it('sets no compact density on a table: every row is 44', () => {
    expect(TSX.filter((file) => /density="compact"/.test(read(file))).map(rel)).toEqual([]);
  });

  it('never cuts a grade name to its first word', () => {
    expect(FILES.filter((file) => /split\(\/\\s\+\/\)\[0\]/.test(read(file))).map(rel)).toEqual([]);
  });
});
