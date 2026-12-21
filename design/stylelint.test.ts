// Proves the CSS rules hold: every rule in stylelint.config.mjs fires on a seeded violation, the
// patterns 11 prescribes pass clean, the token and font files are exempt, and every *.module.css
// keeps all of its rules inside @layer components (11 §13.1, which no built-in rule can express).
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const configFile = join(repo, 'stylelint.config.mjs');
const MODULE = join(repo, 'packages/ui/src/Seed/Seed.module.css');

async function lint(code: string, file = MODULE): Promise<string[]> {
  const { results } = await stylelint.lint({ code, codeFilename: file, configFile });
  const [r] = results;
  if (!r) throw new Error('no lint result');
  expect(r.invalidOptionWarnings).toEqual([]); // a broken config would otherwise pass everything
  expect(r.parseErrors).toEqual([]);
  return r.warnings.map((w) => w.rule);
}

const rule = (css: string): string => `@layer components {\n  .root { ${css} }\n}\n`;

// [what it catches, the rule that must fire, CSS]
const SEEDED: [string, string, string][] = [
  ['a hex colour', 'color-no-hex', rule('color: #106CF7;')],
  ['a named colour', 'color-named', rule('color: red;')],
  ['a colour function', 'function-disallowed-list', rule('background: rgb(0 0 0);')],
  ['color-mix', 'function-disallowed-list', rule('background: color-mix(in srgb, var(--color-bg) 50%, transparent);')],
  ['rem', 'unit-disallowed-list', rule('margin: 1rem;')],
  ['vh', 'unit-disallowed-list', rule('min-block-size: 100vh;')],
  ['a raw px length', 'declaration-property-value-disallowed-list', rule('inset-block-start: 12px;')],
  ['a primitive colour', 'declaration-property-value-disallowed-list', rule('background: var(--blue-600);')],
  ['a primitive in a border', 'declaration-property-value-disallowed-list', rule('border: var(--size-border) solid var(--gray-200);')],
  ['truncation', 'declaration-property-value-disallowed-list', rule('text-overflow: ellipsis;')],
  ['overflow: auto outside the ScrollArea', 'declaration-property-value-disallowed-list', rule('overflow-y: auto;')],
  ['overflow: scroll on an axis outside the ScrollArea', 'declaration-property-value-disallowed-list', rule('overflow: hidden scroll;')],
  ['a hover state on content', 'selector-disallowed-list', '@layer components {\n  .card:hover { background-color: var(--color-bg-hover); }\n}\n'],
  ['a hovered attribute on content', 'selector-disallowed-list', '@layer components {\n  .row[data-hovered] { background-color: var(--color-bg-hover); }\n}\n'],
  ['a removed focus ring', 'declaration-property-value-disallowed-list', rule('outline: none;')],
  ['transition-property: all', 'declaration-property-value-disallowed-list', rule('transition-property: all;')],
  ['a non-colour token as a colour', 'declaration-property-value-allowed-list', rule('color: var(--text-body);')],
  ['padding not from the spacing scale', 'declaration-property-value-allowed-list', rule('padding: var(--size-control-md);')],
  ['one dock size as padding, without the other', 'declaration-property-value-allowed-list', rule('padding-block-end: var(--dock-size, 0px);')],
  ['a radius that is not a token', 'declaration-property-value-allowed-list', rule('border-radius: var(--space-2);')],
  ['a fixed text-box height', 'declaration-property-value-allowed-list', rule('block-size: var(--size-control-md);')],
  ['a max height not in svh', 'declaration-property-value-allowed-list', rule('max-block-size: 50%;')],
  ['a z-index number', 'declaration-property-value-allowed-list', rule('z-index: 10;')],
  ['a colour transition', 'declaration-property-value-allowed-list', rule('transition-property: background-color;')],
  ['a layout transition', 'declaration-property-value-allowed-list', rule('transition-property: inline-size;')],
  ['a raw duration', 'declaration-property-value-allowed-list', rule('transition-duration: 100ms;')],
  ['a font size that is not a type token', 'declaration-property-value-allowed-list', rule('font-size: var(--space-4);')],
  ['font-weight 600', 'declaration-property-value-allowed-list', rule('font-weight: 600;')],
  ['the transition shorthand', 'property-disallowed-list', rule('transition: opacity var(--motion-fast);')],
  ['line clamping', 'property-disallowed-list', rule('-webkit-line-clamp: 2;')],
  ['!important', 'declaration-no-important', rule('color: var(--color-text) !important;')],
  ['@keyframes outside motion.css', 'at-rule-disallowed-list', '@layer components {\n  @keyframes spin { to { transform: rotate(1turn); } }\n}\n'],
  ['@font-face outside fonts.css', 'at-rule-disallowed-list', '@font-face { font-family: "X"; }\n'],
  [':focus', 'selector-pseudo-class-disallowed-list', '@layer components {\n  .root:focus { outline-color: var(--color-focus-ring); }\n}\n'],
  ['a weight change on selection', 'rule-selector-property-disallowed-list', '@layer components {\n  .root[data-selected] { font-weight: var(--text-label-weight); }\n}\n'],
  ['a padding change on hover', 'rule-selector-property-disallowed-list', '@layer components {\n  .root:hover { padding: var(--space-2); }\n}\n'],
  ['a border width on aria-current', 'rule-selector-property-disallowed-list', '@layer components {\n  .root[aria-current="page"] { border-width: var(--size-border); }\n}\n'],
  ['a swapped label taken out of layout', 'rule-selector-property-disallowed-list', '@layer components {\n  .label[aria-hidden="true"] { display: none; }\n}\n'],
  ['a third breakpoint', 'media-feature-name-value-allowed-list', '@layer components {\n  @media (width >= 800px) { .root { display: grid; } }\n}\n'],
];

// 11 §6.3, §13.3 and §11.2's patterns, and §12.3's edge cases: all must pass.
const COMPLIANT = `/* the §6.3 popover, menu item and relay; the §13.3 card; §11.2's reservations; <main>'s end (§11.7, AG-00) */
@layer components {
  .popover {
    --nest-r: var(--radius-popover);
    --nest-inset: var(--space-1);
    border: var(--size-border) solid var(--color-border);
    border-radius: var(--nest-r);
    corner-shape: var(--corner-shape);
    padding: calc(var(--nest-inset) - var(--size-border));
    box-shadow: var(--shadow-2);
    z-index: var(--z-popover);
    transition-property: opacity, transform;
    transition-duration: var(--motion-fast);
    transition-timing-function: var(--motion-ease);
  }
  .item { border-radius: max(var(--radius-2), calc(var(--nest-r) - var(--nest-inset))); }
  .relay { border-radius: var(--radius-8); --nest-r: var(--radius-8); --nest-inset: var(--space-0-5); padding: var(--nest-inset); }
  .card { display: grid; gap: var(--space-4); padding: var(--space-5); border: var(--size-border) solid var(--color-border); border-radius: var(--radius-card); }
  .edge { margin-block-start: calc(var(--space-2) - 1px); margin-inline: calc(-1 * var(--space-2)); }
  .status { min-block-size: 1lh; min-inline-size: 12ch; font-variant-numeric: tabular-nums; }
  .main { padding-block-end: calc(var(--dock-size, 0px) + var(--dock-offset, 0px)); }
  .label { font-size: var(--text-label); line-height: var(--text-label-lh); font-weight: var(--text-label-weight); color: var(--color-text-muted); }
  .icon { block-size: var(--size-icon-md); fill: currentColor; stroke: currentColor; }
  .root[data-pressed] { background-color: var(--color-bg-pressed); }
  .swap { display: inline-grid; }
  .swap > * { grid-area: 1 / 1; }
  .swap > [aria-hidden="true"] { visibility: hidden; }
  .root[data-focus-visible] { outline: var(--size-focus-ring) solid var(--color-focus-ring); outline-offset: var(--size-focus-ring-offset); }
  @media (width >= 600px) { .card { padding: var(--space-6); } }
  @media (width >= 1024px) { .card { gap: var(--space-5); } }
}
`;

describe('stylelint.config.mjs (11 §12.3)', () => {
  it.each(SEEDED)('catches %s (%s)', async (_what, ruleName, css) => {
    expect(await lint(css)).toContain(ruleName);
  });

  it('passes the patterns 11 prescribes', async () => {
    expect(await lint(COMPLIANT)).toEqual([]);
  });

  it('lets only the ScrollArea\'s own styles scroll, and keeps its other rules', async () => {
    const scrolls = rule('overflow: hidden auto;');
    expect(await lint(scrolls, join(repo, 'packages/ui/src/ScrollArea/ScrollArea.module.css'))).toEqual([]);
    expect(await lint(scrolls)).toContain('declaration-property-value-disallowed-list');
    expect(await lint(rule('overflow: hidden; inset-block-start: 12px;'), join(repo, 'packages/ui/src/ScrollArea/ScrollArea.module.css'))).toContain('declaration-property-value-disallowed-list');
    expect(await lint(rule('overflow: hidden; overflow-x: clip; overflow-y: visible;'))).toEqual([]);
  });

  it('lets only the control components\' own styles change on hover', async () => {
    const hover = '@layer components {\n  .root[data-hovered] { background-color: var(--color-bg-hover); }\n}\n';
    expect(await lint(hover, join(repo, 'packages/ui/src/Button/Button.module.css'))).toEqual([]);
    expect(await lint(hover, join(repo, 'packages/ui/src/Card/Card.module.css'))).toContain('selector-disallowed-list');
    expect(await lint(hover)).toContain('selector-disallowed-list');
  });

  it('exempts the token, font and motion files, and only those', async () => {
    const generated = ':root { --gray-900: #1A1A1A; --space-1: 4px; } @font-face { font-family: "Manrope"; } @keyframes spin { to { transform: rotate(1turn); } }';
    for (const f of ['packages/ui/src/tokens.css', 'packages/ui/src/fonts/fonts.css', 'packages/ui/src/motion.css'])
      expect(await lint(generated, join(repo, f))).toEqual([]);
    expect(await lint(generated)).not.toEqual([]);
  });

  it('keeps the committed tokens.css and fonts.css clean under the exemption', async () => {
    for (const f of ['packages/ui/src/tokens.css', 'packages/ui/src/fonts/fonts.css'])
      expect(await lint(readFileSync(join(repo, f), 'utf8'), join(repo, f))).toEqual([]);
  });
});

/** Why a module's CSS is not wholly inside one `@layer components { }` block, or null when it is. */
function outsideLayer(css: string): string | null {
  const s = css.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const head = '@layer components {';
  if (!s.startsWith(head)) return 'does not start with @layer components {';
  let depth = 0;
  for (let i = head.length - 1; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'") {
      const end = s.indexOf(c, i + 1);
      if (end < 0) return 'an unterminated string';
      i = end;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i === s.length - 1 ? null : 'rules after the @layer components block';
  }
  return 'unbalanced braces';
}

function moduleFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'dist') return [];
    const p = join(dir, e.name);
    return e.isDirectory() ? moduleFiles(p) : e.name.endsWith('.module.css') ? [p] : [];
  });
}

describe('no unlayered component CSS (11 §13.1)', () => {
  it.each([
    ['.a { color: var(--color-text); }', 'does not start with @layer components {'],
    ['@layer components { .a { color: var(--color-text); } }\n.b { color: var(--color-text); }', 'rules after the @layer components block'],
    ['@layer components { .a { content: "}"; } ', 'unbalanced braces'],
    ['/* note */\n@layer components {\n  .a { content: "{"; }\n}\n', null],
  ])('reads %j as %s', (css, want) => {
    expect(outsideLayer(css)).toBe(want);
  });

  it('holds for every *.module.css in the repo', () => {
    const bad = moduleFiles(repo)
      .map((f) => [relative(repo, f), outsideLayer(readFileSync(f, 'utf8'))])
      .filter(([, why]) => why !== null);
    expect(bad).toEqual([]);
  });
});

// Nothing compiles the kit's CSS against tokens.css, and Stylelint's patterns accept a misspelt
// token, so a typo would silently fall back to the initial value. Every var(--x) must name a token,
// a property the same file declares, or one of 11's documented local properties.
// 11 §6.3: --nest-* are set by a container and read by its listed children; 11 §10, §11.6: --bar is set inline;
// React Aria sets --trigger-width inline on a Select's or ComboBox's popover
// 11 §11.7 rule 6: NoticeBar's ResizeObserver writes --dock-size on the root; AppShell reads it
// 11 §11.7 rule 7: the fixed ActionBar (AG-00's decision) writes --dock-offset there; NoticeBar and AppShell read it
const LOCAL = new Set(['--nest-r', '--nest-inset', '--bar', '--trigger-width', '--dock-size', '--dock-offset', '--mark-x', '--mark-w', '--bell-ring']); // --mark-*: the selection mark's place, written inline by useSelectionMark; --bell-ring: the surface a control draws under its bell's unread dot, set by the control's own states (RoleNav, AppShell) and read by BellPanel.module.css

describe('every custom property a module reads exists', () => {
  const tokens = new Set(readFileSync(join(repo, 'packages/ui/src/tokens.css'), 'utf8').match(/--[\w-]+(?=\s*:)/g));

  it('finds the token set', () => {
    expect(tokens.has('--color-text')).toBe(true);
    expect(tokens.size).toBeGreaterThan(200);
  });

  it.each(moduleFiles(join(repo, 'packages')).map((f) => [relative(repo, f), f]))('%s', (_rel, file) => {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const declared = new Set(css.match(/--[\w-]+(?=\s*:)/g));
    const unknown = [...css.matchAll(/var\(\s*(--[\w-]+)/g)]
      .map((m) => m[1] ?? '')
      .filter((name) => !tokens.has(name) && !declared.has(name) && !LOCAL.has(name));
    expect(unknown).toEqual([]);
  });
});
