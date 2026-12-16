// @vitest-environment node
// Goals' structure, checked from its source: what the area imports, what its eager route files pull in, how big a component is,
// and that no part writes its own styles or interactive elements. These are the rules a reviewer would check by reading; here
// a change that breaks one fails a test.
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

describe('Goals: the drawer\'s top strip', () => {
  it('never cuts a status or a date: its columns wrap, with no mask, ellipsis or hidden overflow on any part of it', () => {
    const css = readFileSync(join(ROOT, 'detail/detail.module.css'), 'utf8');
    const rules = [...css.matchAll(/\.(summary|summaryColumn|summaryLabel|summaryValue|summaryBar)\s*\{([^}]*)\}/g)];
    expect(rules.map((rule) => rule[1])).toEqual(['summary', 'summaryColumn', 'summaryLabel', 'summaryValue', 'summaryBar']);
    for (const rule of rules) expect(rule[2], `.${rule[1]}`).not.toMatch(/mask-image|text-overflow|overflow(-x|-y)?:\s*hidden/);
    expect(rules[0]?.[2]).toMatch(/flex-wrap:\s*wrap/); // a second line, not a cut
    // the drawer does not use the kit's SummaryRow, which fades each value out at its edge
    expect(readFileSync(join(ROOT, 'detail/GoalSummary.tsx'), 'utf8')).not.toMatch(/SummaryRow/);
  });
});

describe('Goals: the alignment tree\'s rows', () => {
  it('give the status chip a slot of its own, as wide as the widest status, so every row\'s bar ends at the same x', () => {
    const css = readFileSync(join(ROOT, 'list/list.module.css'), 'utf8');
    const slot = /\.treeStatus\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(slot).toMatch(/min-inline-size:\s*calc\(var\(--space-12\) \* 2\)/); // 96: the widest chip is 89
    expect(slot).toMatch(/flex:\s*none/);
    expect(readFileSync(join(ROOT, 'list/AlignmentTree.tsx'), 'utf8')).toMatch(/<span className=\{styles\.treeStatus\}>\s*<StatusPill/);
  });
});

const FILES = sources(ROOT);
const COMPONENTS = FILES.filter((file) => file.endsWith('.tsx'));
const read = (path: string): string => readFileSync(path, 'utf8');
const rel = (path: string): string => relative(ROOT, path);

/** The static relative imports of a file (an `import()` is a chunk of its own), resolved to paths. */
function importsOf(path: string): string[] {
  const found = [...read(path).matchAll(/(?:from|^import)\s+'(\.[^']*)'/gm)].map((match) => match[1] as string);
  return found.map((spec) => resolve(dirname(path), spec));
}

describe('Goals: its own chunk', () => {
  const ALLOWED_OUTSIDE = [/\/spa\/shared\//, /\/spa\/areas\/_kit\//, /\/spa\/format\.ts$/, /\/spa\/apiClient\.ts$/, /\/spa\/routing\//];

  it("imports no other area's code, only shared/, _kit/ and the app's own helpers", () => {
    const outside = FILES.flatMap((file) => importsOf(file).filter((target) => !target.startsWith(`${ROOT}/`)).map((target) => ({ file: rel(file), target })));
    expect(outside.filter(({ target }) => !ALLOWED_OUTSIDE.some((allowed) => allowed.test(target)))).toEqual([]);
  });

  it('keeps the first screen light: area.ts reaches only the route facts, the queries, the skeleton and what it draws', () => {
    const seen = new Set<string>();
    const walk = (path: string): void => {
      const file = FILES.find((candidate) => candidate.replace(/\.tsx?$/, '') === path.replace(/\.(tsx?|css)$/, '') && !candidate.endsWith('.css'));
      if (file === undefined || seen.has(file)) return;
      seen.add(file);
      importsOf(file).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    };
    importsOf(join(ROOT, 'area.ts')).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    const eager = [...seen].map(rel).sort();
    // the drawers, the forms, the approvals and the alignment tree are reached by `import()` from lazy.ts: nothing eager may pull them in
    expect(eager.filter((file) => /^(detail|forms)\//.test(file) || /^list\/(Approvals|AlignmentTree|GoalsList|ViewBody)\.tsx$/.test(file) || file === 'lazy.ts' || file === 'pages.tsx')).toEqual([]);
    expect(eager).toEqual(EAGER);
  });

  it('loads the drawers, the forms, the approvals and the alignment tree by import(), each a chunk of its own', () => {
    const lazy = read(join(ROOT, 'lazy.ts'));
    for (const target of ['./detail/ObjectiveDrawer.tsx', './forms/CreateDrawer.tsx', './list/Approvals.tsx', './list/AlignmentTree.tsx']) {
      expect(lazy, target).toContain(`import('${target}')`);
    }
    expect(read(join(ROOT, 'detail/lazyForm.ts'))).toContain("import('./DrawerForm.tsx')");
  });
});

describe('Goals: components', () => {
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
      // text between tags that has a letter in it, outside braces: a sentence written inline (comments left out)
      const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      const inline = [...code.matchAll(/>([^<>{}\n=]*[A-Za-z]{3,}[^<>{}\n]*)</g)].map((match) => match[1]);
      expect(inline, `${rel(file)}: inline text`).toEqual([]);
    }
  });

  it('writes no unit or percentage of its own: they come from copy.ts', () => {
    for (const file of FILES.filter((candidate) => rel(candidate) !== 'copy.ts')) {
      const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(code, `${rel(file)}: unit literal`).not.toMatch(/\bunit="[^"]/);
      expect(code, `${rel(file)}: percentage literal`).not.toMatch(/\}%`/);
    }
  });

  it('leaves the API to queries.ts: no component names an endpoint', () => {
    for (const file of FILES.filter((candidate) => rel(candidate) !== 'queries.ts')) {
      expect(read(file), `${rel(file)}: endpoint`).not.toMatch(/WS_OKR_ENDPOINTS/);
    }
  });
});

/** What the first screen's code is made of: the route's facts, the words, the queries, and the skeleton with the parts it draws. */
const EAGER = [
  'copy.ts',
  'list/ApprovalsSkeleton.tsx',
  'list/Filters.tsx',
  'list/Overview.tsx',
  'list/columns.ts',
  'model.ts',
  'options.ts',
  'queries.ts',
  'skeleton.tsx',
  'tabs.ts',
];

describe('Goals: one look (ui-standards 4 and 5.3)', () => {
  const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

  it("keeps every table row at 44 and draws a key result's menu as the one icon row menu", () => {
    for (const file of sources(ROOT)) expect(readFileSync(file, 'utf8'), relative(ROOT, file)).not.toMatch(/density=/);
    expect(read('detail/KeyResultRow.tsx')).toMatch(/<Menu[^>]*kind="more"/s);
  });

  it("gives the weekly chart's legend its series' total, how far the line moved over the weeks shown (never its mean), so the average-progress tile's figure is not on the page twice", () => {
    const overview = read('list/Overview.tsx');
    expect(overview).toMatch(/legendChange\(/);
    expect(overview).not.toMatch(/seriesAverage|chart\.average/);
    expect(overview).not.toMatch(/GOALS\.chart\.percent\(lastWeek\)/);
    // and a chart with nothing to draw names no series
    expect(overview).toMatch(/drawn \? series\.map/); // an empty `items` list draws no legend (the kit's ChartLegend)
  });

  it('puts no button in an empty card but the filter reset: "New goal" is the header\'s alone', () => {
    expect(read('list/EmptyGoals.tsx').match(/action=/g)).toHaveLength(1);
    expect(read('components/PanelEmpty.tsx')).not.toMatch(/children|secondaryAction/);
  });
});
