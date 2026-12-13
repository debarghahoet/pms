// @vitest-environment node
// Sign-in's structure, checked from its source: what the area imports, what its eager route files pull in, how big a
// component is, that no part writes its own styles or interactive elements, and that staging's code is reached only
// through the literal staging branches, so production's build has none of it. These are the rules a reviewer would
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

describe('Sign-in: its own chunk', () => {
  const ALLOWED_OUTSIDE = [/\/spa\/shared\//, /\/spa\/areas\/_kit\//, /\/spa\/format\.ts$/, /\/spa\/apiClient\.ts$/, /\/spa\/routing\//];

  it("imports no other area's code, only shared/, _kit/ and the app's own helpers", () => {
    const outside = FILES.flatMap((file) => importsOf(file).filter((target) => !target.startsWith(`${ROOT}/`)).map((target) => ({ file: rel(file), target })));
    expect(outside.filter(({ target }) => !ALLOWED_OUTSIDE.some((allowed) => allowed.test(target)))).toEqual([]);
  });

  it('keeps the eager route files light: area.ts reaches only the copy and the staging gate', () => {
    const seen = new Set<string>();
    const walk = (path: string): void => {
      const file = FILES.find((candidate) => candidate.replace(/\.tsx?$/, '') === path.replace(/\.(tsx?|css)$/, ''));
      if (file === undefined || seen.has(file)) return;
      seen.add(file);
      importsOf(file).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    };
    importsOf(join(ROOT, 'area.ts')).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    expect([...seen].map(rel).sort()).toEqual(['copy.ts', 'staging.ts']);
  });
});

describe('Sign-in: staging stays out of production', () => {
  it("is reached only by `import()` inside `import.meta.env.MODE === 'staging'`, and nothing else imports it", () => {
    const STAGING_ONLY = /^(personas\.tsx|staging\/)/;
    for (const file of FILES) {
      const code = read(file);
      for (const target of importsOf(file).map(rel)) {
        if (!STAGING_ONLY.test(target)) continue;
        expect(STAGING_ONLY.test(rel(file)), `${rel(file)} imports ${target}`).toBe(true);
      }
      for (const match of code.matchAll(/import\('\.\/(personas\.tsx|staging\/[^']*)'\)/g)) {
        const before = code.slice(0, match.index);
        expect(before.lastIndexOf("import.meta.env.MODE === 'staging'"), `${rel(file)}: ${match[0]}`).toBeGreaterThan(-1);
      }
    }
  });

  it('puts data-staging-only on the root of each staging page, and nowhere else', () => {
    const marked = COMPONENTS.filter((file) => read(file).includes('data-staging-only')).map(rel).sort();
    expect(marked).toEqual(['staging/StagingSignIn.tsx', 'staging/StepUpPage.tsx']);
  });
});

describe('Sign-in: components', () => {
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

  it('keeps its words in copy files: no sentence in a component', () => {
    for (const file of COMPONENTS) {
      const inline = [...read(file).matchAll(/>([^<>{}\n]*[A-Za-z]{3,}[^<>{}\n]*)</g)].map((match) => match[1]);
      expect(inline, `${rel(file)}: inline text`).toEqual([]);
    }
  });

  it('calls the API only from queries files and the sign-in hooks, never from a component', () => {
    for (const file of COMPONENTS) expect(read(file), rel(file)).not.toMatch(/\bapi\.request\(/);
  });
});

describe('Sign-in: the product preview at every width (O-29)', () => {
  const css = read(join(ROOT, 'landing/preview.module.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const ladder = new Set(['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-8']);

  it('is never hidden outright: the preview is a grid at every width, with no display: none on it', () => {
    const rule = /\.preview\s*{([^}]*)}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/display:\s*grid;/);
    expect(rule).not.toMatch(/display:\s*none/);
    expect(css).not.toMatch(/@media\s*\(width\s*>=\s*600px\)\s*{\s*\.preview/);
  });

  it('below 600 keeps the first figure and the progress chart in one column, and drops the other tiles and the goal tree', () => {
    const phone = css.slice(css.indexOf('@media (width < 600px)'));
    expect(phone).toMatch(/\.kpis\s*{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(phone).toMatch(/\.kpis > :nth-child\(n \+ 2\),\s*\.row > \.goalsCard\s*{\s*display:\s*none;/);
  });

  it('spaces its cards on the ladder (4, 8, 12, 16, 20, 32)', () => {
    const used = [...css.matchAll(/gap:\s*var\((--space-[\w-]+)\)/g)].map((match) => match[1] as string);
    expect(used.length).toBeGreaterThan(0);
    for (const token of used) expect(ladder.has(token), token).toBe(true);
  });

  it('draws the chart card in two text sizes: its title and its callout and ticks', () => {
    const chart = (source: string): string[] => [...source.matchAll(/font-size:\s*var\((--text-[\w-]+)\)/g)].map((match) => match[1] as string);
    const rules = ['.cardTitle', '.callout', '.ticks'].map((name) => new RegExp(`\\${name}\\s*{([^}]*)}`).exec(css)?.[1] ?? '');
    expect(new Set(rules.flatMap(chart))).toEqual(new Set(['--text-card-title', '--text-caption']));
  });
});

describe('Sign-in: the hero\'s gaps are on the ladder (O-07)', () => {
  const css = read(join(ROOT, 'landing/hero.module.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const ladder = new Set(['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-8']);

  it('puts 4, 8, 12, 16, 20 or 32 between every part of the hero, never the 24 between the words and the sign-in', () => {
    const used = [...css.matchAll(/(?:row-|column-)?gap:\s*var\((--space-[\w-]+)\)/g)].map((match) => match[1] as string);
    expect(used.length).toBeGreaterThan(0);
    for (const token of used) expect(ladder.has(token), token).toBe(true);
    expect(css).toMatch(/\.text\s*{[^}]*justify-items:[^}]*gap:\s*var\(--space-4\);/);
  });
});
