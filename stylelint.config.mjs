// Component and global CSS rules (09 §11; 11 §2.5, §7.1, §12.3). Built-in rules only, no plugins.
// The rules are 11 §12.3's config as written, plus its "primitive colours" row, a ban on the
// primitive palette in any property (11 §13.2: "Hex, rgb(), primitives (--blue-600)") and §11.12's
// swap rule (a label hidden with aria-hidden keeps its box).
// Token, font and motion files are exempt. design/stylelint.test.ts proves every rule fires.
const geometry = [
  '/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-width)?$/',
  '/^(padding|margin)/', '/^(width|height|inline-size|block-size)$/',
  'font-weight', 'font-size', 'letter-spacing', 'line-height',
];

/** @type {import('stylelint').Config} */
export default {
  ignoreFiles: ['**/node_modules/**', '**/dist/**'],
  rules: {
    // colour: semantic tokens only
    'color-no-hex': true,
    'color-named': 'never',
    'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix'],
    // lengths: tokens only; 0px (calc fallbacks) and 1px hairlines are the exceptions
    'unit-disallowed-list': ['rem', 'em', 'pt', 'vh', 'dvh', 'lvh'],
    'declaration-property-value-disallowed-list': {
      '/.*/': [
        '/(^|[^\\w.-])(?!(0|1)px\\b)\\d*\\.?\\d+px\\b/',
        '/var\\(--(gray|blue|green|amber|red|mint|sky|purple)-/',       // primitives: semantic --color-* only (11 §13.2)
      ],
      'text-overflow': ['ellipsis'],                 // 1.4.12: no truncation of meaningful text
      '/^overflow(-x|-y|-block|-inline)?$/': ['/\\b(auto|scroll|overlay)\\b/'],   // ui-standards 3.7: only the kit's ScrollArea scrolls (its own styles are the override below)
      '/^outline(-style)?$/': ['none', '0'],         // the focus ring is never removed
      'transition-property': ['/all/'],
    },
    'declaration-property-value-allowed-list': {
      // colour properties take semantic tokens (11 §12.3, "What the rules can't see")
      '/^(color|background-color|border-color|outline-color|fill|stroke)$/': ['/var\\(--color-/', 'currentColor', 'transparent', 'inherit'],
      // spacing tokens, the nest inset (DESIGN.md rule S1) and the declared control paddings
      '/^(padding|margin|gap|row-gap|column-gap)/': ['0', 'auto', '/var\\(--(space|layout)-/', '/var\\(--nest-inset\\)/', '/var\\(--size-[\\w-]+-padding-block\\)/', '/^calc\\(var\\(--dock-size, 0px\\) \\+ var\\(--dock-offset, 0px\\)\\)$/'],  // the last: <main>'s end, the notice bar's and the fixed action bar's measured sizes (§11.7 rules 6, 7; AG-00's fixed bar; local)
      // semantic radii, the container's own --nest-r, and the concentric formula (§6.3), verbatim
      '/radius$/': ['0', '/^var\\(--radius-[\\w-]+\\)$/', '/^var\\(--nest-r\\)$/',
        '/^max\\(var\\(--radius-2\\), calc\\(var\\(--nest-r\\) - var\\(--nest-inset\\)\\)\\)$/'],
      '/^(height|block-size)$/': ['0', 'auto', '100%', '1lh', '/^var\\(--size-(icon|checkbox|radio)/'],   // no fixed-height text boxes
      '/^(max-height|max-block-size)$/': ['none', '/svh/'],
      'z-index': ['/^var\\(--z-/'],
      'transition-property': ['none', '/^(opacity|transform|translate)(, (opacity|transform|translate))*$/'],   // translate is a transform: the tour's card is placed by it and glides by it
      '/^(transition|animation)-duration$/': ['/^var\\(--motion-/'],
      '/^(font-size|line-height)$/': ['/^var\\(--text-/', 'inherit'],
      'font-weight': ['/^var\\(--(font-weight|text)-/', 'inherit'],
    },
    'property-disallowed-list': ['transition', '/line-clamp$/'],   // write transition-property explicitly
    'declaration-no-important': true,
    'at-rule-disallowed-list': ['keyframes', 'font-face', 'property'], // these live only in the exempt files
    // no hover states (ui-standards §4): cards, tiles, rows and charts look the same under the pointer; only the controls below may change on hover
    'selector-disallowed-list': ['/:hover/', '/\\[data-hovered\\]/'],
    'selector-pseudo-class-disallowed-list': ['focus'],               // use :focus-visible or [data-focus-visible]
    // state never changes geometry (§11.13)
    'rule-selector-property-disallowed-list': {
      '/:(hover|focus-visible|focus-within|active)|\\[data-(hovered|pressed|focused|focus-visible|selected|pending|current)\\]|\\[aria-(selected|current|pressed|checked)/': geometry,
      // a swapped-out label keeps its box: hidden by visibility, never removed (§11.12, LS-8)
      '/\\[aria-hidden/': ['display', ...geometry],
    },
    'media-feature-name-value-allowed-list': { '/width$/': ['600px', '1024px'] },   // 09's two breakpoints only
  },
  overrides: [
    {
      // the controls: one step of their own fill or ink on hover, nothing else (the geometry rule below still holds)
      files: [
        '**/Button/*.css', '**/Link/*.css', '**/Menu/*.css', '**/Select/*.css', '**/ComboBox/*.css', '**/Checkbox/*.css', '**/RadioGroup/*.css', '**/Tabs/*.css',
        '**/SegmentedControl/*.css', '**/PeriodPicker/*.css', '**/Pager/*.css', '**/RoleNav/*.css', '**/AppShell/*.css', '**/Drawer/*.css', '**/Toast/*.css', '**/Tree/*.css',
        '**/routing/personMenu.module.css', '**/routing/menuList.module.css', '**/areas/_kit/kit.module.css',
      ],
      rules: { 'selector-disallowed-list': null },
    },
    {
      // the one place a box may scroll: the kit's ScrollArea (3.7). Its rules are the base ones, less the overflow ban.
      files: ['**/ScrollArea/*.css'],
      rules: {
        'declaration-property-value-disallowed-list': {
          '/.*/': [
            '/(^|[^\\w.-])(?!(0|1)px\\b)\\d*\\.?\\d+px\\b/',
            '/var\\(--(gray|blue|green|amber|red|mint)-/',
          ],
          'text-overflow': ['ellipsis'],
          '/^outline(-style)?$/': ['none', '0'],
          'transition-property': ['/all/'],
        },
      },
    },
    {
      files: ['**/tokens.css', '**/fonts.css', '**/motion.css'],
      rules: {
        'color-no-hex': null, 'function-disallowed-list': null, 'unit-disallowed-list': null,
        'declaration-property-value-disallowed-list': null, 'declaration-property-value-allowed-list': null,
        'at-rule-disallowed-list': null, 'media-feature-name-value-allowed-list': null,
      },
    },
  ],
};
