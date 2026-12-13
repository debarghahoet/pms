// Checks of docs/design/ui-standards.md that read the source: the icon roles (§4), no hover states (§4), and the weights (§1.2).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

function files(dir: string, ext: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, ext, out);
    else if (ext.test(name)) out.push(path);
  }
  return out;
}
const css = [...files(join(repo, 'packages/ui/src'), /\.css$/), ...files(join(repo, 'apps/pms-web/spa'), /\.css$/)].filter((f) => !/(tokens|fonts|motion)\.css$/.test(f));
const strip = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '');
const rel = (f: string): string => relative(repo, f);

/** The styles of the controls: buttons, links, menu items, navigation items, segments and the like may change their own fill or ink by one step on hover. */
const CONTROL_STYLES = [
  'Button', 'Link', 'Menu', 'Select', 'ComboBox', 'Checkbox', 'RadioGroup', 'Tabs', 'SegmentedControl', 'PeriodPicker', 'Pager', 'RoleNav', 'AppShell', 'Drawer', 'Toast', 'Tree',
  'routing/personMenu', 'routing/menuList', 'areas/_kit/kit',
];

describe('ui standards: icons have four roles', () => {
  it('draws a tinted icon tile only in a card\'s header: no other style defines a tile', () => {
    const tiles = css.filter((f) => /\.(tile|iconTile|icon-tile)\b/.test(strip(readFileSync(f, 'utf8')))).map(rel);
    expect(tiles).toEqual(['packages/ui/src/Card/Card.module.css']);
  });

  it('keeps the task rows (Home, My tasks, My team: one shared row) free of tiles and fills: a bare glyph, muted or in the urgency colour', () => {
    const source = strip(readFileSync(join(repo, 'apps/pms-web/spa/shared/taskRow/taskRow.module.css'), 'utf8'));
    const glyph = /\.glyph\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(glyph).not.toMatch(/background|border/);
    expect(glyph).toMatch(/color:\s*var\(--color-text-muted\);/);
    expect(source).toMatch(/\.glyph\[data-urgency="overdue"\]\s*{\s*color:\s*var\(--color-danger-text\);/);
    expect(source).toMatch(/\.glyph\[data-urgency="soon"\]\s*{\s*color:\s*var\(--color-warning-text\);/);
  });
});

describe('ui standards: no hover states', () => {
  it('styles :hover and [data-hovered] only in the control components\' own styles', () => {
    const offenders = css
      .filter((f) => /:hover|\[data-hovered\]/.test(strip(readFileSync(f, 'utf8'))))
      .map(rel)
      .filter((f) => !CONTROL_STYLES.some((c) => f.includes(`/${c}`)));
    expect(offenders).toEqual([]);
  });

  it('never lifts, shades or rings a card, KPI tile, list row or table row on hover', () => {
    for (const f of ['packages/ui/src/Card/Card.module.css', 'packages/ui/src/KpiStrip/KpiStrip.module.css', 'packages/ui/src/DataTable/DataTable.module.css', 'apps/pms-web/spa/areas/home/components/attention/attention.module.css']) {
      expect(strip(readFileSync(join(repo, f), 'utf8')), f).not.toMatch(/:hover|\[data-hovered\]/);
    }
  });
});

describe('ui standards: one weight', () => {
  it('sets weight 500 only through the KPI value and the current navigation item', () => {
    const tokens = readFileSync(join(repo, 'packages/ui/src/tokens.css'), 'utf8');
    const medium = [...tokens.matchAll(/(--text-[\w-]+-weight):\s*var\(--font-weight-medium\)/g)].map((m) => m[1]);
    expect(medium.sort()).toEqual(['--text-kpi-weight']);
  });

  it('uses the medium weight in no style but the KPI value\'s', () => {
    const users = css.filter((f) => /font-weight-medium/.test(strip(readFileSync(f, 'utf8')))).map(rel);
    expect(users).toEqual(['packages/ui/src/KpiStrip/KpiStrip.module.css', 'packages/ui/src/StatTile/StatTile.module.css']);
  });
});
