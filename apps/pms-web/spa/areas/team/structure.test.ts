// @vitest-environment node
// My team's structure, checked from its source: what the area imports, what its eager route files pull in, how big a component is, that no part
// writes its own styles or interactive elements, that its words are in copy.ts, and the standards a reviewer would check by reading: the spacing
// ladder, at most three text sizes in a card, rows of 44 that stay one line, and the page parts in their order.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = dirname(fileURLToPath(import.meta.url));
const UI = resolve(ROOT, '../../../../../packages/ui/src');

function sources(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path, pattern);
    return pattern.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

const FILES = sources(ROOT, /\.(ts|tsx)$/);
// the area's styles and the shared task row's, which its attention list is drawn with
const STYLES = [...sources(ROOT, /\.css$/), join(ROOT, '../../shared/taskRow/taskRow.module.css')];
const read = (path: string): string => readFileSync(path, 'utf8');
const rel = (path: string): string => relative(ROOT, path);

/** The static relative imports of a file (an `import()` is a chunk of its own), resolved to files of the area or to a path outside it. */
function importsOf(path: string): string[] {
  const found = [...read(path).matchAll(/(?:from|^import)\s+'(\.[^']*)'/gm)].map((match) => match[1] as string);
  return found.map((spec) => resolve(dirname(path), spec));
}

describe('My team: its own chunk', () => {
  const ALLOWED_OUTSIDE = [/\/spa\/shared\//, /\/spa\/areas\/_kit\//, /\/spa\/format\.ts$/, /\/spa\/apiClient\.ts$/, /\/spa\/routing\//];

  it("imports no other area's code, only shared/, _kit/ and the app's own helpers", () => {
    const outside = FILES.flatMap((file) => importsOf(file).filter((target) => !target.startsWith(`${ROOT}/`)).map((target) => ({ file: rel(file), target })));
    expect(outside.filter(({ target }) => !ALLOWED_OUTSIDE.some((allowed) => allowed.test(target)))).toEqual([]);
  });

  it('keeps the eager route files light: area.ts reaches only the route facts, the queries, the skeleton and what the skeleton draws', () => {
    const seen = new Set<string>();
    const walk = (path: string): void => {
      const file = FILES.find((candidate) => candidate.replace(/\.tsx?$/, '') === path.replace(/\.(tsx?|css)$/, ''));
      if (file === undefined || seen.has(file)) return;
      seen.add(file);
      importsOf(file).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    };
    importsOf(join(ROOT, 'area.ts')).filter((target) => target.startsWith(`${ROOT}/`)).forEach(walk);
    const eager = [...seen].map(rel).sort();
    // the lazy pages are imported with `import()`, which the walk does not follow: nothing else may pull them in
    expect(eager.filter((file) => /^(model\.ts|pages\.tsx|person\/|components\/(People|Person|Progress|Standing|Team|Attention)Card)/.test(file))).toEqual([]);
    expect(eager).toEqual(['columns.ts', 'components/AttentionItem.tsx', 'components/PeriodControl.tsx', 'components/ShowFilter.tsx', 'copy.ts', 'queries.ts', 'route.ts', 'skeleton.tsx']);
  });
});

describe('My team: components', () => {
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
      const inline = [...read(file).matchAll(/>([^<>{}\n]*[A-Za-z]{3,}[^<>{}\n]*)</g)].map((match) => match[1]);
      expect(inline, `${rel(file)}: inline text`).toEqual([]);
    }
  });

  it('draws a state only through the one StateChip, and no tinted tile in a list or a table', () => {
    for (const file of FILES.filter((candidate) => candidate.endsWith('.tsx'))) {
      const code = read(file);
      expect(code, `${rel(file)}: chip colour`).not.toMatch(/family=\{?['"](good|progress|waiting|problem|idle)['"]/);
      expect(code, `${rel(file)}: icon tile`).not.toMatch(/IconTile/);
    }
  });
});

describe('My team: the standards, from its styles', () => {
  const css = STYLES.map((file) => read(file)).join('\n');
  /** The spacing ladder: 4, 8, 12, 16, 20 and the section's 32 (and the half step a glyph is centred with, which is not a gap). */
  const LADDER = ['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-8', '--space-section', '--space-grid', '--space-card'];
  const SCALE = ['--text-xs', '--text-sm', '--text-ui', '--text-md', '--text-xl', '--text-3xl', '--text-4xl'];

  it('uses only the ladder\'s gaps, and tokens for every one', () => {
    const gaps = [...css.matchAll(/(?:^|\s)(?:row-)?gap:\s*([^;]+);/gm)].flatMap((match) => [...(match[1] as string).matchAll(/var\((--[a-z0-9-]+)\)/g)].map((token) => token[1] as string));
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.filter((token) => !LADDER.includes(token))).toEqual([]);
    expect(css).not.toMatch(/(?:^|\s)(?:row-|column-)?gap:\s*\d/m);
  });

  it('puts each level of an item inside a larger gap than the one it holds, and no gap at two levels', () => {
    const gapOf = (selector: string): string | undefined => new RegExp(`${selector.replace(/[.[\]>]/g, '\\$&')}\\s*\\{[^}]*?gap:\\s*var\\((--space-[a-z0-9-]+)\\)`).exec(css)?.[1];
    // lines of one item 4 < inside one item 8 < items of a list 12 < the drawer's groups 20
    expect(gapOf('.words')).toBe('--space-1');
    expect(gapOf('.person')).toBe('--space-2');
    expect(gapOf('.stack')).toBe('--space-3');
    expect(gapOf('.row .rowLink[data-variant="standalone"]')).toBe('--space-3');
    expect(gapOf('.drawerBody')).toBe('--space-5');
  });

  it('uses only the type scale, at no more than three sizes in a card: the card\'s title (15) and the 14 and 12 of its rows, chips and notes', () => {
    const sizes = [...css.matchAll(/font-size:\s*var\((--[a-z0-9-]+)\)/g)].map((match) => match[1] as string);
    expect(sizes.filter((token) => !SCALE.includes(token))).toEqual([]);
    expect([...new Set(sizes)].sort()).toEqual(['--text-ui', '--text-xs']);
    expect(css).not.toMatch(/font-weight:\s*(?!var\(--font-weight-regular\))/); // weight 400 everywhere
    expect(css).not.toMatch(/font-size:\s*\d/);
  });

  it('has no hover state, no scrollbar of its own and no colour but a token', () => {
    expect(css).not.toMatch(/:hover/);
    expect(css).not.toMatch(/overflow(-[xy])?:\s*(auto|scroll)/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });
});

describe('My team: one-line rows at 44, the card as the row\'s height', () => {
  it('has the kit set a regular row at 44, and the tables here truncate (one line to a cell) inside a flush table', () => {
    expect(read(join(UI, 'tokens.css'))).toMatch(/--size-row-regular:\s*44px;/);
    const table = read(join(UI, 'DataTable/DataTable.module.css'));
    expect(table).toMatch(/--size-row-regular/);
    for (const file of ['components/PeopleCard.tsx', 'person/GoalsCard.tsx', 'person/TargetsCard.tsx']) {
      const code = read(join(ROOT, file));
      expect(code, file).toMatch(/\btruncate\b/);
      expect(code, file).toMatch(/\bflush\b/);
      expect(code, file).not.toMatch(/density=/); // the regular density: no row height of its own
    }
    // a fact or a line of a card's list is 44 as well
    expect(read(join(ROOT, 'components/team.module.css'))).toMatch(/\.fact \{[^}]*min-block-size: var\(--size-row-regular\);/);
    expect(read(join(ROOT, 'components/team.module.css'))).toMatch(/\.line \{[^}]*min-block-size: var\(--size-row-regular\);/);
  });

  it('makes each table\'s card a fixed card, so a long list scrolls inside it and pages in its foot', () => {
    expect(read(join(ROOT, 'components/PeopleCard.tsx'))).toMatch(/<Card[^>]*\bfixed\b/s);
    expect(read(join(ROOT, 'components/PeopleCard.tsx'))).toMatch(/PEOPLE_PAGE/);
    expect(read(join(ROOT, 'model.ts'))).toMatch(/PEOPLE_PAGE = 10;/);
  });

  it('puts the numbers last in each table, which the kit checks when the table renders', () => {
    const columns = read(join(ROOT, 'columns.ts'));
    for (const name of ['PEOPLE_COLUMNS', 'GOAL_COLUMNS', 'TARGET_COLUMNS']) {
      const body = columns.slice(columns.indexOf(`export const ${name}`));
      const list = body.slice(0, body.indexOf('];'));
      const ends = list.split('\n').filter((line) => line.includes("id:"));
      const aligned = ends.map((line) => line.includes("align: 'end'"));
      expect(aligned.lastIndexOf(false), name).toBeLessThan(aligned.indexOf(true));
    }
  });
});

describe('My team: the page\'s parts, from its source', () => {
  it('composes the header, the toolbar, the figures, then the rows of cards, the dashboard in two rows and the person page in three', () => {
    const team = read(join(ROOT, 'pages.tsx'));
    expect(team.indexOf('<Toolbar')).toBeGreaterThan(-1);
    expect(team.indexOf('<Toolbar')).toBeLessThan(team.indexOf('<TeamKpis'));
    expect(team.indexOf('<DashRow')).toBeLessThan(team.indexOf('<TeamKpis')); // the job first, the figures after it (ui-standards 5.8)
    expect(team.indexOf('<Toolbar')).toBeLessThan(team.indexOf('<DashRow'));
    expect([...team.matchAll(/<DashRow/g)]).toHaveLength(2);
    const person = read(join(ROOT, 'person/PersonPage.tsx'));
    expect(person.indexOf('<Toolbar')).toBeLessThan(person.indexOf('<PersonKpis'));
    expect(person.indexOf('<DashRow')).toBeLessThan(person.indexOf('<PersonKpis')); // goals and targets first, the figures after them
    expect(person.indexOf('<PersonKpis')).toBeLessThan(person.indexOf('<DashRow', person.indexOf('<PersonKpis')));
    expect([...person.matchAll(/<DashRow/g)]).toHaveLength(3);
  });

  it('draws the skeletons from the same row types and columns as the pages', () => {
    const skeleton = read(join(ROOT, 'skeleton.tsx'));
    const rowsOf = (code: string): string[] => [...code.matchAll(/<DashRow height="(\w+)" columns="([\d-]+)"/g)].map((m) => `${m[1]}/${m[2]}`);
    expect(rowsOf(skeleton)).toEqual([...rowsOf(read(join(ROOT, 'pages.tsx'))), ...rowsOf(read(join(ROOT, 'person/PersonPage.tsx')))]);
    expect(skeleton).toMatch(/PEOPLE_COLUMNS/);
    expect(read(join(ROOT, 'components/PeopleCard.tsx'))).toMatch(/PEOPLE_COLUMNS/);
  });
});

describe('My team: one look (ui-standards 1.4, 2 and 5.3)', () => {
  const css = read(join(ROOT, 'components/team.module.css'));
  const code = (file: string): string => read(join(ROOT, file));

  it("draws the drawer's labels in the muted ink, as the person page does", () => {
    expect(css).toMatch(/\.drawerBody dt \{[^}]*color: var\(--color-text-muted\);/);
    expect(css).toMatch(/\.fact dt \{[^}]*color: var\(--color-text-muted\);/);
  });

  it('draws goals by status with the bar list Insights uses, from the one shared component with the same props (O-02b)', () => {
    const own = code('components/StandingCard.tsx');
    expect(own).toMatch(/<GoalStatusBars label=\{S\.title\} labels=\{S\} counts=\{goals\} \/>/);
    expect(own).not.toMatch(/ProgressBar/);
    const insights = readFileSync(new URL('../insights/components/overview/GoalsCard.tsx', import.meta.url), 'utf8');
    expect(insights).toMatch(/<GoalStatusBars label=\{G\.chart\} labels=\{G\.statuses\} counts=/);
  });

  it("gives the 'Last 1:1' column a width that fits a date and its suffix", () => {
    expect(code('columns.ts')).toMatch(/id: 'lastOneOnOne'[^}]*width: '(\d+rem|\d+ch)'/);
  });

  it('states what the tiles say once: the progress legend carries how far the series moved over the weeks shown, and the person page repeats no tile figure', () => {
    expect(code('components/ProgressCard.tsx')).toMatch(/legendChange\(/);
    expect(code('components/ProgressCard.tsx')).not.toMatch(/\bactions=/);
    const cards = code('person/FactsCards.tsx');
    expect(cards).not.toMatch(/c\.held\b|c\.received\b|c\.current\b/);
  });
});
