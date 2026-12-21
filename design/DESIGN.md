---
version: "0.1"
name: hoe-pms-design-system
description: The design system for an internal, business-critical performance management system. A calm, dense, data-heavy product UI on a white canvas with a true-grey ladder, near-black ink and one chromatic accent (brand blue), used sparingly. Tables first, words and shapes for status, and no colour by rating level. This front matter is the single source of truth for token values; tokens.css is generated from it by build_tokens.py.

# ---------------------------------------------------------------------------
# Base format groups: colors, typography, rounded, spacing, components.
# Extension groups (documented in "Iteration Guide"): font, shape, sizes, icons,
# controls, elevation, z, motion, layout, breakpoints, nesting, ladder,
# derivations, contrast_pairs, media.
# A value in {group.token} or {group.token.field} form is a reference.
# ---------------------------------------------------------------------------

colors:
  # Primitives: brand blue. Only the steps the semantic map uses.
  blue-50: "#F1F0FD"      # derived: 8% accent on white (see derivations)
  blue-100: "#E3E1FB"     # pale accent tint: hatched bars, the soft side of a chart
  blue-600: "#4F46E5"     # the accent: one confident indigo, 6.29:1 with white text; the primary button, the current item, links and the primary chart series
  blue-700: "#4338CA"     # accent hover, links
  blue-800: "#3730A3"     # accent pressed, link hover
  # Primitives: mint, the comparison series of a chart and nothing else
  mint-200: "#C9F5E6"     # a pale mint fill (the second segment of a bar)
  mint-400: "#4FD1A8"     # the end of the gauge's gradient
  mint-500: "#22A67F"     # the comparison line: 3.08:1 on white
  # Primitives: cool slate greys (a faint blue cast, the same family as the accent)
  gray-0: "#FFFFFF"
  gray-50: "#F2F4F8"      # the page canvas: a cool tint the white surfaces lift off
  gray-100: "#EBEDF2"
  gray-200: "#E3E6EC"
  gray-300: "#CED3DC"
  gray-400: "#9AA3B2"
  gray-500: "#6B7587"
  gray-600: "#596375"     # secondary text: quieter than ink, 4.85:1 or better on every surface it sits on
  gray-900: "#101828"     # ink: a deep slate, never pure black
  # Primitives: sky (state family "in progress") and purple (state family "waiting on someone else"): hues that are never the indigo accent
  sky-50: "#E6F3FB"
  sky-200: "#A9D0E8"
  sky-700: "#0A5F8F"      # 6.10:1 on its tint, 6.89:1 on white
  purple-50: "#F2ECFB"
  purple-200: "#CDB6EA"
  purple-700: "#6B2FB5"   # 6.73:1 on its tint, 7.78:1 on white
  # Primitives: status (text and background from 09 §11.2, measured there)
  green-25: "#F3FAF5"     # the lightest green: an empty cell of the good zone
  green-50: "#E6F4EA"
  green-200: "#A8CCB2"
  green-500: "#27905A"    # chart fills only (3:1 or better on the track)
  green-700: "#16702F"
  amber-25: "#FFFAEC"     # the lightest amber
  amber-50: "#FFF4D6"
  amber-200: "#DCC696"
  amber-500: "#B8730A"    # chart fills only
  amber-700: "#8A5A00"
  red-25: "#FEF6F5"       # the lightest red
  red-50: "#FDECEA"
  red-200: "#E7B0AB"
  red-500: "#D14436"      # chart fills only
  red-700: "#B42318"
  # Semantic: text
  text: "{colors.gray-900}"
  text-muted: "{colors.gray-600}"
  text-faint: "{colors.gray-400}"        # the third ink, about 45%: decoration only (a separator, a tick), never a word anyone must read
  text-disabled: "{colors.gray-400}"
  text-link: "{colors.blue-700}"
  text-link-hover: "{colors.blue-800}"
  # Semantic: surfaces
  bg-canvas: "{colors.gray-0}"
  bg-subtle: "{colors.gray-50}"
  bg-hover: "{colors.gray-100}"
  bg-pressed: "{colors.gray-200}"
  bg-disabled: "{colors.gray-100}"
  bg-track: "{colors.gray-100}"          # the track of a segmented control and of a group of figures: the raised option sits on it
  # Semantic: borders
  border: "{colors.gray-200}"
  border-subtle: "{colors.gray-100}"   # the quiet edge of a card on the tinted canvas (the shadow does the lifting)
  border-strong: "{colors.gray-300}"
  border-control: "{colors.gray-500}"
  # Semantic: accent (the one chromatic colour)
  accent: "{colors.blue-600}"
  accent-hover: "{colors.blue-700}"
  accent-pressed: "{colors.blue-800}"
  on-accent: "{colors.gray-0}"
  accent-subtle-bg: "{colors.blue-50}"
  focus-ring: "{colors.blue-600}"
  # Semantic: status
  success-text: "{colors.green-700}"
  success-bg: "{colors.green-50}"
  success-border: "{colors.green-200}"
  success-solid: "{colors.green-700}"
  warning-text: "{colors.amber-700}"
  warning-bg: "{colors.amber-50}"
  warning-border: "{colors.amber-200}"
  danger-text: "{colors.red-700}"
  danger-bg: "{colors.red-50}"
  danger-border: "{colors.red-200}"
  info-text: "{colors.blue-700}"
  info-bg: "{colors.blue-50}"
  info-border: "{colors.blue-100}"
  # Semantic: state families (ui-standards, "Every state has its own colour family"): idle = neutral-*, progress = sky, waiting = purple,
  # good = success-*, attention = warning-*, problem = danger-*. The 700 text shades are also the colour of a status number
  progress-text: "{colors.sky-700}"
  progress-bg: "{colors.sky-50}"
  progress-border: "{colors.sky-200}"
  waiting-text: "{colors.purple-700}"
  waiting-bg: "{colors.purple-50}"
  waiting-border: "{colors.purple-200}"
  neutral-text: "{colors.gray-900}"
  neutral-bg: "{colors.gray-100}"
  neutral-border: "{colors.gray-200}"
  # Semantic: data display (CSS bars and rings; neutral slate for a plain share so the accent stays rare, calm fills for a status, never by rating level)
  data-bar: "{colors.blue-600}"
  data-track: "{colors.gray-100}"
  data-positive: "{colors.green-500}"
  data-caution: "{colors.amber-500}"
  data-negative: "{colors.red-500}"
  # Semantic: zones of a grid (what a cell means, by colour and by its label: good is green, steady amber, attention red). A tint and a
  # stronger edge of the same hue; an empty cell keeps its zone at the lighter step
  zone-good: "{colors.green-50}"
  zone-good-border: "{colors.green-200}"
  zone-good-empty: "{colors.green-25}"
  zone-good-empty-border: "{colors.green-50}"
  zone-steady: "{colors.amber-50}"
  zone-steady-border: "{colors.amber-200}"
  zone-steady-empty: "{colors.amber-25}"
  zone-steady-empty-border: "{colors.amber-50}"
  zone-attention: "{colors.red-50}"
  zone-attention-border: "{colors.red-200}"
  zone-attention-empty: "{colors.red-25}"
  zone-attention-empty-border: "{colors.red-50}"
  # Semantic: charts (pure SVG; indigo leads, mint only compares, the rest is soft grey; never by colour alone)
  chart-primary: "{colors.blue-600}"
  chart-primary-soft: "{colors.blue-100}"
  chart-secondary: "{colors.mint-500}"
  chart-secondary-fill: "{colors.mint-400}"
  chart-secondary-soft: "{colors.mint-200}"
  chart-grid: "{colors.gray-200}"
  chart-axis: "{colors.gray-500}"       # axis numbers: the lightest grey still read at 4.5:1, so the frame stays quiet and every tick is legible
  chart-dot: "{colors.gray-200}"
  chart-hatch: "{colors.gray-300}"
  callout-bg: "{colors.gray-900}"
  callout-text: "{colors.gray-0}"
  # Semantic: overlays, watermark and print (ink #101828 = rgb 16, 24, 40)
  scrim: "rgba(16, 24, 40, 0.4)"
  watermark: "rgba(16, 24, 40, 0.08)"
  watermark-print: "rgba(16, 24, 40, 0.12)"
  print-text: "{colors.gray-900}"
  print-border: "{colors.gray-500}"

font:
  sans: "Manrope, 'Manrope Fallback', system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif"
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
  weight-regular: "400"
  weight-medium: "500"
  numeric: tabular-nums

typography:
  # The type scale (11 §3). Weight 400 unless a role says otherwise.
  xs:
    fontFamily: "{font.sans}"
    fontSize: 12px
    fontWeight: "{font.weight-regular}"
    lineHeight: 16px
    letterSpacing: 0px
  sm:
    fontFamily: "{font.sans}"
    fontSize: 13px
    fontWeight: "{font.weight-regular}"
    lineHeight: 20px
    letterSpacing: 0px
  ui:
    fontFamily: "{font.sans}"
    fontSize: 14px
    fontWeight: "{font.weight-regular}"
    lineHeight: 20px
    letterSpacing: 0px
  md:
    fontFamily: "{font.sans}"
    fontSize: 15px
    fontWeight: "{font.weight-regular}"
    lineHeight: 20px
    letterSpacing: -0.15px
  body:
    fontFamily: "{font.sans}"
    fontSize: 16px
    fontWeight: "{font.weight-regular}"
    lineHeight: 24px
    letterSpacing: 0px
  lg:
    fontFamily: "{font.sans}"
    fontSize: 18px
    fontWeight: "{font.weight-regular}"
    lineHeight: 28px
    letterSpacing: -0.18px
  xl:
    fontFamily: "{font.sans}"
    fontSize: 20px
    fontWeight: "{font.weight-regular}"
    lineHeight: 28px
    letterSpacing: -0.2px
  2xl:
    fontFamily: "{font.sans}"
    fontSize: 24px
    fontWeight: "{font.weight-regular}"
    lineHeight: 32px
    letterSpacing: -0.36px
  3xl:
    fontFamily: "{font.sans}"
    fontSize: 28px
    fontWeight: "{font.weight-regular}"
    lineHeight: 36px
    letterSpacing: -0.56px
  4xl:
    fontFamily: "{font.sans}"
    fontSize: 36px
    fontWeight: "{font.weight-regular}"
    lineHeight: 40px
    letterSpacing: -0.9px
  # Roles: what each piece of UI uses. Each references the scale.
  page-title:
    fontFamily: "{font.sans}"
    fontSize: "{typography.3xl.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.3xl.lineHeight}"
    letterSpacing: "{typography.3xl.letterSpacing}"
  section-title:
    fontFamily: "{font.sans}"
    fontSize: "{typography.xl.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.xl.lineHeight}"
    letterSpacing: "{typography.xl.letterSpacing}"
  card-title:
    fontFamily: "{font.sans}"
    fontSize: "{typography.md.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.md.lineHeight}"
    letterSpacing: "{typography.md.letterSpacing}"
  label:
    fontFamily: "{font.sans}"
    fontSize: "{typography.ui.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.ui.lineHeight}"
    letterSpacing: "{typography.ui.letterSpacing}"
  control:
    fontFamily: "{font.sans}"
    fontSize: "{typography.ui.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.ui.lineHeight}"
    letterSpacing: "{typography.ui.letterSpacing}"
  field:                              # the typed text in a field; 16 below 600 px so iOS Safari does not zoom (media: touch)
    fontFamily: "{font.sans}"
    fontSize: "{typography.ui.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.ui.lineHeight}"
    letterSpacing: "{typography.ui.letterSpacing}"
  help:
    fontFamily: "{font.sans}"
    fontSize: "{typography.sm.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.sm.lineHeight}"
    letterSpacing: "{typography.sm.letterSpacing}"
  caption:
    fontFamily: "{font.sans}"
    fontSize: "{typography.xs.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.xs.lineHeight}"
    letterSpacing: "{typography.xs.letterSpacing}"
  overline:
    fontFamily: "{font.sans}"
    fontSize: "{typography.xs.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.xs.lineHeight}"
    letterSpacing: 0.6px
  chip:
    fontFamily: "{font.sans}"
    fontSize: "{typography.xs.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.xs.lineHeight}"
    letterSpacing: "{typography.xs.letterSpacing}"
  figure:
    fontFamily: "{font.sans}"
    fontSize: "{typography.xl.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.xl.lineHeight}"
    letterSpacing: "{typography.xl.letterSpacing}"
    fontVariantNumeric: "{font.numeric}"
  kpi:
    fontFamily: "{font.sans}"
    fontSize: "{typography.4xl.fontSize}"
    fontWeight: "{font.weight-medium}"
    lineHeight: "{typography.4xl.lineHeight}"
    letterSpacing: "{typography.4xl.letterSpacing}"
    fontVariantNumeric: "{font.numeric}"
  code:
    fontFamily: "{font.mono}"
    fontSize: "{typography.sm.fontSize}"
    fontWeight: "{font.weight-regular}"
    lineHeight: "{typography.sm.lineHeight}"
    letterSpacing: 0px

rounded:
  "0": 0px
  "2": 2px
  "4": 4px
  "6": 6px
  "8": 8px
  "10": 10px
  "12": 12px
  "14": 14px
  "16": 16px
  "20": 20px
  "28": 28px              # the closed sidebar's pill only (ui-standards 3.7d: its 40 round buttons' 20 + its 8 of padding)
  full: 9999px
  control: "{rounded.10}"
  checkbox: "{rounded.4}"
  chip: "{rounded.full}"
  segment-track: "{rounded.14}"
  card: "{rounded.16}"
  popover: "{rounded.12}"
  dialog: "{rounded.20}"
  sidebar: "{rounded.28}"

shape:
  corner: round           # v1 (D93)
  squircle-when-supported: "off"   # the switch (D93): "on" makes the generator emit a live @supports block

spacing:
  "0": 0px
  "0-5": 2px
  "1": 4px
  "1-5": 6px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "8": 32px
  "10": 40px
  "12": 48px
  "16": 64px
  # Roles: the one scale every layout reads, so the same kind of gap is the same size everywhere.
  tight: "{spacing.2}"       # inside a group: a label to its value, the lines of a card body
  group: "{spacing.3}"       # between groups: a heading to its content, the blocks of a card
  body: "{spacing.4}"        # a card's header to its body
  grid: "{spacing.5}"        # between the cards of a grid: never less than a card's padding
  card: "{spacing.5}"        # a card's padding: one value for every card
  header: "{spacing.8}"      # a page header to its toolbar to its content: the same distance as between sections
  section: "{spacing.8}"     # one section of a page to the next
  page: "{layout.gutter}"    # a page's side padding: 32, 24 below 1024 px, 16 below 600 px

sizes:
  control-sm: 32px
  control-md: 36px        # the default
  control-lg: 40px
  control-touch: 44px     # every control that acts, below 600 px
  target-min: 24px        # WCAG 2.5.8
  icon-sm: 16px
  icon-md: 20px
  checkbox: 16px
  radio: 16px
  chip: 24px
  row-compact: 32px      # long admin lists: one line of text or a chip
  row-regular: 44px      # the default table row: one line of text or a chip
  row-list: 56px         # a row of a list in a card: an icon tile, a title over its meta, and a chevron: fixed, two lines that do not wrap
  row-control: 48px      # rows that hold a control (SCR-27 work ethics, SCR-33 Approve and Return)
  border: 1px             # the hairline (the one exception to the grid, 11 §4)
  accent-bar: 3px         # the marker bar at the edge of the current item and the selected figure (the second exception to the grid)
  focus-ring: 2px
  focus-ring-offset: 2px

icons:
  stroke-sm: 1.5px        # 16 px icons, with vector-effect: non-scaling-stroke
  stroke-md: 1.67px       # 20 px icons (the brand homepage's stroke)

controls:
  # height = content + 2 x paddingBlock + borders x border. Checked by (c).
  # content is the tallest thing the box may hold: a line box, a chip or a control.
  # paddingBlock is declared, not derived, so the check can fail.
  control-sm:
    height: "{sizes.control-sm}"
    content: "{typography.control.lineHeight}"
    paddingBlock: 5px
    border: "{sizes.border}"
    borders: "2"
  control-md:
    height: "{sizes.control-md}"
    content: "{typography.control.lineHeight}"
    paddingBlock: 7px
    border: "{sizes.border}"
    borders: "2"
  control-lg:
    height: "{sizes.control-lg}"
    content: "{typography.control.lineHeight}"
    paddingBlock: 9px
    border: "{sizes.border}"
    borders: "2"
  control-touch:
    height: "{sizes.control-touch}"
    content: "{typography.control.lineHeight}"
    paddingBlock: 11px
    border: "{sizes.border}"
    borders: "2"
  # A field's typed text is 16 on a phone (a 24 line), a control's label stays 14 (a 20 line): the box is the same size, so the padding differs.
  field-sm:
    height: "{sizes.control-sm}"
    content: "{typography.field.lineHeight}"
    paddingBlock: 5px
    border: "{sizes.border}"
    borders: "2"
  field-md:
    height: "{sizes.control-md}"
    content: "{typography.field.lineHeight}"
    paddingBlock: 7px
    border: "{sizes.border}"
    borders: "2"
  field-lg:
    height: "{sizes.control-lg}"
    content: "{typography.field.lineHeight}"
    paddingBlock: 9px
    border: "{sizes.border}"
    borders: "2"
  field-touch:
    height: "{sizes.control-touch}"
    content: "{typography.body.lineHeight}"
    paddingBlock: 9px
    border: "{sizes.border}"
    borders: "2"
  chip:
    height: "{sizes.chip}"
    content: "{typography.chip.lineHeight}"
    paddingBlock: 3px
    border: "{sizes.border}"
    borders: "2"
  # A segmented control: a track holding pills. Its padding is the nest inset (segmented-segment); the pill is a control-sm.
  segmented:
    height: "{sizes.control-lg}"
    content: "{sizes.control-sm}"
    paddingBlock: 4px
    border: "{sizes.border}"
    borders: "0"
  # Table rows: cells are vertical-align: middle and the row height is a minimum;
  # paddingBlock is the least clearance around the tallest content. One hairline per row.
  row-compact:
    height: "{sizes.row-compact}"
    content: "{sizes.chip}"
    paddingBlock: 3.5px
    border: "{sizes.border}"
    borders: "1"
  row-regular:
    height: "{sizes.row-regular}"
    content: "{sizes.chip}"
    paddingBlock: 9.5px
    border: "{sizes.border}"
    borders: "1"
  row-control:
    height: "{sizes.row-control}"
    content: "{sizes.control-sm}"
    paddingBlock: 7.5px
    border: "{sizes.border}"
    borders: "1"
  # The shell's top bar holds one row of controls; its separator is a shadow, so it adds no height.
  header:
    height: "{layout.header-height}"
    content: "{sizes.control-md}"
    paddingBlock: 10px
    border: "{sizes.border}"
    borders: "0"
  header-touch:
    height: "{layout.header-height}"
    content: "{sizes.control-touch}"
    paddingBlock: 6px
    border: "{sizes.border}"
    borders: "0"

components:
  button-primary:
    backgroundColor: "{colors.accent}"
    backgroundColorHover: "{colors.accent-hover}"
    backgroundColorPressed: "{colors.accent-pressed}"
    textColor: "{colors.on-accent}"
    borderColor: "{colors.accent}"
    typography: "{typography.control}"
    fontWeight: "{font.weight-medium}"
    rounded: "{rounded.control}"
    minHeight: "{sizes.control-md}"
    padding: "{controls.control-md.paddingBlock} {spacing.4}"
  button-secondary:
    backgroundColor: "{colors.bg-canvas}"
    backgroundColorHover: "{colors.bg-hover}"
    backgroundColorPressed: "{colors.bg-pressed}"
    textColor: "{colors.text}"
    borderColor: "{colors.border-strong}"
    typography: "{typography.control}"
    fontWeight: "{font.weight-medium}"
    rounded: "{rounded.control}"
    minHeight: "{sizes.control-md}"
    padding: "{controls.control-md.paddingBlock} {spacing.4}"
  button-quiet:
    backgroundColor: transparent
    backgroundColorHover: "{colors.bg-hover}"
    backgroundColorPressed: "{colors.bg-pressed}"
    textColor: "{colors.text}"
    borderColor: transparent
    typography: "{typography.control}"
    fontWeight: "{font.weight-medium}"
    rounded: "{rounded.control}"
    minHeight: "{sizes.control-md}"
    padding: "{controls.control-md.paddingBlock} {spacing.3}"
  # CMP-01's danger variant (kill switch, end delegation, revoke): outlined, not filled (a filled
  # danger button is 11 §17's "Later"). Only backgrounds contrast_pairs checks for danger text.
  # Proposed by AG-09 for the design reviewer (5 Dec 2026).
  button-danger:
    backgroundColor: "{colors.bg-canvas}"
    backgroundColorHover: "{colors.danger-bg}"
    backgroundColorPressed: "{colors.danger-bg}"
    textColor: "{colors.danger-text}"
    borderColor: "{colors.danger-border}"
    borderColorPressed: "{colors.danger-text}"
    typography: "{typography.control}"
    fontWeight: "{font.weight-medium}"
    rounded: "{rounded.control}"
    minHeight: "{sizes.control-md}"
    padding: "{controls.control-md.paddingBlock} {spacing.4}"
  text-input:
    backgroundColor: "{colors.bg-canvas}"
    textColor: "{colors.text}"
    placeholderColor: "{colors.text-muted}"
    borderColor: "{colors.border-control}"
    borderColorFocus: "{colors.accent}"
    typography: "{typography.field}"
    rounded: "{rounded.control}"
    minHeight: "{sizes.control-md}"
    padding: "{controls.field-md.paddingBlock} {spacing.3}"
  checkbox:
    backgroundColor: "{colors.bg-canvas}"
    backgroundColorChecked: "{colors.accent}"
    markColor: "{colors.on-accent}"
    borderColor: "{colors.border-control}"
    rounded: "{rounded.checkbox}"
    size: "{sizes.checkbox}"
    labelGap: "{spacing.2}"
  chip:
    backgroundColor: "{colors.neutral-bg}"
    textColor: "{colors.neutral-text}"
    borderColor: "{colors.neutral-border}"
    typography: "{typography.chip}"
    rounded: "{rounded.chip}"
    minHeight: "{sizes.chip}"
    padding: "{controls.chip.paddingBlock} {spacing.2}"
    iconSize: "{sizes.icon-sm}"
    iconGap: "{spacing.1-5}"
  card:
    backgroundColor: "{colors.bg-canvas}"
    textColor: "{colors.text}"
    borderColor: "{colors.border-subtle}"
    typography: "{typography.ui}"
    rounded: "{rounded.card}"
    padding: "{spacing.card}"
    shadow: "{elevation.shadow-1}"
  popover:
    backgroundColor: "{colors.bg-canvas}"
    textColor: "{colors.text}"
    borderColor: "{colors.border}"
    typography: "{typography.ui}"
    rounded: "{rounded.popover}"
    padding: "calc({spacing.1} - {sizes.border})"
    shadow: "{elevation.shadow-2}"
    zIndex: "{z.popover}"
  dialog:
    backgroundColor: "{colors.bg-canvas}"
    textColor: "{colors.text}"
    borderColor: "{colors.border}"
    typography: "{typography.ui}"
    rounded: "{rounded.dialog}"
    padding: "{spacing.5}"      # one container padding: a dialog and a drawer pad 20, as a card does
    shadow: "{elevation.shadow-3}"
    zIndex: "{z.dialog}"
    scrim: "{colors.scrim}"
  table-container:
    backgroundColor: "{colors.bg-canvas}"
    textColor: "{colors.text}"
    headerBackgroundColor: "{colors.bg-subtle}"
    headerTypography: "{typography.label}"
    borderColor: "{colors.border-subtle}"
    typography: "{typography.ui}"
    rounded: "{rounded.card}"
    rowMinHeight: "{sizes.row-regular}"
    rowMinHeightCompact: "{sizes.row-compact}"
    rowMinHeightWithControl: "{sizes.row-control}"
    cellPadding: "{controls.row-regular.paddingBlock} {spacing.3}"
    shadow: "{elevation.shadow-1}"

elevation:
  shadow-0: none
  shadow-1: "0 1px 2px rgba(16, 24, 40, 0.04), 0 4px 12px -2px rgba(16, 24, 40, 0.04)"
  shadow-2: "0 12px 32px -4px rgba(16, 24, 40, 0.12), 0 2px 6px rgba(16, 24, 40, 0.04)"
  shadow-3: "0 24px 56px -8px rgba(16, 24, 40, 0.18), 0 4px 12px rgba(16, 24, 40, 0.06)"
  shadow-raised: "0 1px 2px rgba(16, 24, 40, 0.06), 0 4px 10px -2px rgba(16, 24, 40, 0.08)"   # the selected pill of a segmented control, the selected figure of a group
  shadow-glow: "0 6px 16px -4px rgba(79, 70, 229, 0.5), 0 1px 2px rgba(79, 70, 229, 0.3)"   # the one primary button

z:
  base: "0"
  sticky: "10"
  banner: "20"
  dialog: "30"
  popover: "40"  # above dialog: a popover opened from a dialog stacks above it (AG-00, 5 Dec 2026)
  skiplink: "50"

motion:
  fast: 120ms
  base: 160ms
  slow: 200ms
  spin: 800ms
  ease: "cubic-bezier(0.2, 0, 0, 1)"
  ease-exit: "cubic-bezier(0.4, 0, 1, 1)"

layout:
  header-height: 56px     # min-height of the top bar (09 §3.1, W-01)
  side-panel-width: 320px # the side-panel column at 1024 px and up (09 §10.5); navigation is a top bar
  content-max: 1280px     # max inline size of the content box, gutters excluded
  gutter: 32px            # 24 px from 600 px, 16 px below 600 px (see media)
  row-kpi: 136px          # a row of figures: every figure card in it is this tall
  row-chart: 424px        # a row of a large chart and a list: every card in it is this tall (a list card holds 5 rows of 56 and its foot)
  row-panel: 312px        # a row of smaller panels (a gauge, columns, a short list, a grid of counts)
  row-chart-touch: 436px  # row-chart below 600 px: a card header is a touch control high there (44, not 32), so the row grows by 12 and the body keeps its height
  row-panel-touch: 324px  # row-panel below 600 px, for the same reason
  kpi-min: 280px          # the narrowest a KPI tile gets in a scrolling strip (more than four tiles, or a phone): the strip scrolls instead of shrinking the tile; a 7-digit value with a short unit fits at 36
  measure: 640px          # max inline size of long-form text (SCR-09 guides, released reviews)

breakpoints:
  sm: 600px               # 09 §10.5; queries use max-width: 599.98px
  lg: 1024px              # 09 §10.5; queries use max-width: 1023.98px

nesting:
  # r_inner = r_outer - inset (inset = border + padding), floor 2 px, when inset < r_outer.
  # Modes: concentric | own (inset >= r_outer) | clip (flush child: inset = border width)
  #        | ring-out (ring radius = r + offset; the rule in force)
  #        | ring-in (r - offset; D92: menu items and listbox options)
  sidebar-pill:
    # the closed sidebar (ui-standards 3.7d): a 56 wide pill holding 40 round buttons at 8 from its edge (13 Dec)
    container: "{rounded.sidebar}"
    inset: "{spacing.2}"
    mode: concentric
    expect: "{rounded.20}"
  popover-menu-item:
    container: "{rounded.popover}"
    inset: "{spacing.1}"
    mode: concentric
    expect: "{rounded.8}"
  card-inset-panel:
    container: "{rounded.card}"
    inset: "{spacing.1}"
    mode: concentric
    expect: "{rounded.12}"
  card-content:
    container: "{rounded.card}"
    inset: "{spacing.card}"
    mode: own
    expect: "{rounded.control}"
  segmented-segment:
    container: "{rounded.segment-track}"
    inset: "{spacing.1}"
    mode: concentric
    expect: "{rounded.10}"
  input-inline-button:
    container: "{rounded.control}"
    inset: "{spacing.0-5}"
    mode: concentric
    expect: "{rounded.8}"
  dialog-inset-panel:
    container: "{rounded.dialog}"
    inset: "{spacing.card}"
    mode: own
    expect: "{rounded.8}"
  table-container-header:
    container: "{rounded.card}"
    inset: "{sizes.border}"
    mode: clip
    expect: none
  ring-control:
    container: "{rounded.control}"
    inset: "{sizes.focus-ring-offset}"
    mode: ring-out
    expect: "{rounded.12}"
  ring-checkbox:
    container: "{rounded.checkbox}"
    inset: "{sizes.focus-ring-offset}"
    mode: ring-out
    expect: "{rounded.6}"
  ring-segment:
    container: "{rounded.4}"
    inset: "{sizes.focus-ring-offset}"
    mode: ring-out
    expect: "{rounded.6}"
  ring-link:
    container: "{rounded.2}"
    inset: "{sizes.focus-ring-offset}"
    mode: ring-out
    expect: "{rounded.4}"
  ring-chip-or-radio:
    container: "{rounded.full}"
    inset: "{sizes.focus-ring-offset}"
    mode: ring-out
    expect: "{rounded.full}"
  ring-menu-item:
    container: "{rounded.8}"
    inset: "{sizes.focus-ring-offset}"
    mode: ring-out
    expect: "{rounded.10}"
  # Later, build only if required: a multi-select PersonPicker. Its chips would be tags at inset 2, not pills.
  input-inline-chip-later:
    container: "{rounded.control}"
    inset: "{spacing.0-5}"
    mode: concentric
    expect: "{rounded.8}"

ladder:
  # Proximity: what belongs together is closer than what does not. Lines of one item 4 < inside one item 8 < items in a list or card 12 < a card's header to its body 16 < a card's padding and the gap between cards 20 < the page header, toolbar, content and sections 32.
  proximity: "{spacing.1} < {spacing.tight} < {spacing.group} < {spacing.body} < {spacing.card} < {spacing.section}"
  # Each line must be strictly increasing: inside a group < between groups < container padding.
  # Forms follow the proximity ladder: a label to its control 4 < fields 12 < field groups 20 < page sections 32.
  page-form: "{spacing.1} < {spacing.group} < {spacing.card} < {spacing.section}"
  card: "{spacing.tight} < {spacing.group} < {spacing.body} < {spacing.card}"
  page: "{spacing.tight} < {spacing.group} < {spacing.card} < {spacing.section}"
  dialog: "{spacing.1} < {spacing.group} < {spacing.body} < {spacing.card}"
  banner: "{spacing.2} < {spacing.3}"
  table-cell: "{spacing.1-5} < {spacing.3}"
  toolbar: "{spacing.2} < {spacing.4}"

derivations:
  # Each derived primitive must equal color-mix(in srgb, A p%, B), rounded per channel.
  blue-50: "{colors.blue-600} 8% {colors.gray-0}"
  green-200: "{colors.green-700} 30% {colors.green-50}"
  amber-200: "{colors.amber-700} 30% {colors.amber-50}"
  red-200: "{colors.red-700} 30% {colors.red-50}"

contrast_pairs:
  # "FG on BG [over BASE] min N" or "exempt FG on BG: reason". Text 4.5, non-text 3.
  text-canvas: "{colors.text} on {colors.bg-canvas} min 4.5"
  text-subtle: "{colors.text} on {colors.bg-subtle} min 4.5"
  text-hover: "{colors.text} on {colors.bg-hover} min 4.5"
  text-pressed: "{colors.text} on {colors.bg-pressed} min 4.5"
  text-selected: "{colors.text} on {colors.accent-subtle-bg} min 4.5"
  text-info-bg: "{colors.text} on {colors.info-bg} min 4.5"
  text-success-bg: "{colors.text} on {colors.success-bg} min 4.5"
  text-warning-bg: "{colors.text} on {colors.warning-bg} min 4.5"
  text-danger-bg: "{colors.text} on {colors.danger-bg} min 4.5"
  text-progress-bg: "{colors.text} on {colors.progress-bg} min 4.5"
  text-waiting-bg: "{colors.text} on {colors.waiting-bg} min 4.5"
  progress-on-bg: "{colors.progress-text} on {colors.progress-bg} min 4.5"
  progress-on-canvas: "{colors.progress-text} on {colors.bg-canvas} min 4.5"
  progress-on-track: "{colors.progress-text} on {colors.bg-track} min 4.5"
  waiting-on-bg: "{colors.waiting-text} on {colors.waiting-bg} min 4.5"
  waiting-on-canvas: "{colors.waiting-text} on {colors.bg-canvas} min 4.5"
  waiting-on-track: "{colors.waiting-text} on {colors.bg-track} min 4.5"
  status-icon-progress: "{colors.progress-text} on {colors.progress-bg} min 3"
  status-icon-waiting: "{colors.waiting-text} on {colors.waiting-bg} min 3"
  focus-progress-bg: "{colors.focus-ring} on {colors.progress-bg} min 3"
  focus-waiting-bg: "{colors.focus-ring} on {colors.waiting-bg} min 3"
  text-watermark: "{colors.text} on {colors.watermark} over {colors.bg-canvas} min 4.5"
  text-watermark-print: "{colors.print-text} on {colors.watermark-print} over {colors.bg-canvas} min 4.5"
  chart-axis-canvas: "{colors.chart-axis} on {colors.bg-canvas} min 4.5"
  muted-canvas: "{colors.text-muted} on {colors.bg-canvas} min 4.5"
  muted-subtle: "{colors.text-muted} on {colors.bg-subtle} min 4.5"
  muted-hover: "{colors.text-muted} on {colors.bg-hover} min 4.5"
  muted-track: "{colors.text-muted} on {colors.bg-track} min 4.5"
  text-zone-good: "{colors.text} on {colors.zone-good} min 4.5"
  muted-zone-good: "{colors.text-muted} on {colors.zone-good} min 4.5"
  text-zone-steady: "{colors.text} on {colors.zone-steady} min 4.5"
  muted-zone-steady: "{colors.text-muted} on {colors.zone-steady} min 4.5"
  text-zone-attention: "{colors.text} on {colors.zone-attention} min 4.5"
  muted-zone-attention: "{colors.text-muted} on {colors.zone-attention} min 4.5"
  muted-zone-good-empty: "{colors.text-muted} on {colors.zone-good-empty} min 4.5"
  muted-zone-steady-empty: "{colors.text-muted} on {colors.zone-steady-empty} min 4.5"
  muted-zone-attention-empty: "{colors.text-muted} on {colors.zone-attention-empty} min 4.5"
  text-track: "{colors.text} on {colors.bg-track} min 4.5"
  success-on-track: "{colors.success-text} on {colors.bg-track} min 4.5"
  danger-on-track: "{colors.danger-text} on {colors.bg-track} min 4.5"
  muted-selected: "{colors.text-muted} on {colors.accent-subtle-bg} min 4.5"
  muted-neutral-bg: "{colors.text-muted} on {colors.neutral-bg} min 4.5"
  muted-info-bg: "{colors.text-muted} on {colors.info-bg} min 4.5"
  muted-watermark: "{colors.text-muted} on {colors.watermark} over {colors.bg-canvas} min 4.5"
  muted-watermark-print: "{colors.text-muted} on {colors.watermark-print} over {colors.bg-canvas} min 4.5"
  link-canvas: "{colors.text-link} on {colors.bg-canvas} min 4.5"
  link-subtle: "{colors.text-link} on {colors.bg-subtle} min 4.5"
  link-hover-bg: "{colors.text-link} on {colors.bg-hover} min 4.5"
  link-selected: "{colors.text-link} on {colors.accent-subtle-bg} min 4.5"
  link-info-bg: "{colors.text-link} on {colors.info-bg} min 4.5"
  link-info-border-tint: "{colors.text-link} on {colors.info-border} min 4.5"
  link-success-bg: "{colors.text-link} on {colors.success-bg} min 4.5"
  link-warning-bg: "{colors.text-link} on {colors.warning-bg} min 4.5"
  link-danger-bg: "{colors.text-link} on {colors.danger-bg} min 4.5"
  link-hover-canvas: "{colors.text-link-hover} on {colors.bg-canvas} min 4.5"
  link-hover-subtle: "{colors.text-link-hover} on {colors.bg-subtle} min 4.5"
  link-hover-selected: "{colors.text-link-hover} on {colors.accent-subtle-bg} min 4.5"
  link-hover-warning-bg: "{colors.text-link-hover} on {colors.warning-bg} min 4.5"
  on-accent: "{colors.on-accent} on {colors.accent} min 4.5"
  on-accent-hover: "{colors.on-accent} on {colors.accent-hover} min 4.5"
  on-accent-pressed: "{colors.on-accent} on {colors.accent-pressed} min 4.5"
  success-on-bg: "{colors.success-text} on {colors.success-bg} min 4.5"
  success-on-canvas: "{colors.success-text} on {colors.bg-canvas} min 4.5"
  warning-on-bg: "{colors.warning-text} on {colors.warning-bg} min 4.5"
  warning-on-canvas: "{colors.warning-text} on {colors.bg-canvas} min 4.5"
  danger-on-bg: "{colors.danger-text} on {colors.danger-bg} min 4.5"
  danger-on-canvas: "{colors.danger-text} on {colors.bg-canvas} min 4.5"
  info-on-bg: "{colors.info-text} on {colors.info-bg} min 4.5"
  info-on-canvas: "{colors.info-text} on {colors.bg-canvas} min 4.5"
  neutral-on-bg: "{colors.neutral-text} on {colors.neutral-bg} min 4.5"
  warning-on-hover: "{colors.warning-text} on {colors.bg-hover} min 4.5"
  warning-on-selected: "{colors.warning-text} on {colors.accent-subtle-bg} min 4.5"
  danger-on-hover: "{colors.danger-text} on {colors.bg-hover} min 4.5"
  danger-on-selected: "{colors.danger-text} on {colors.accent-subtle-bg} min 4.5"
  success-on-hover: "{colors.success-text} on {colors.bg-hover} min 4.5"
  success-on-selected: "{colors.success-text} on {colors.accent-subtle-bg} min 4.5"
  info-on-hover: "{colors.info-text} on {colors.bg-hover} min 4.5"
  muted-pressed: "{colors.text-muted} on {colors.bg-pressed} min 4.5"
  print-text: "{colors.print-text} on {colors.gray-0} min 4.5"
  control-border-canvas: "{colors.border-control} on {colors.bg-canvas} min 3"
  control-border-subtle: "{colors.border-control} on {colors.bg-subtle} min 3"
  control-border-hover: "{colors.border-control} on {colors.bg-hover} min 3"
  control-border-selected: "{colors.border-control} on {colors.accent-subtle-bg} min 3"
  focus-canvas: "{colors.focus-ring} on {colors.bg-canvas} min 3"
  focus-subtle: "{colors.focus-ring} on {colors.bg-subtle} min 3"
  focus-hover: "{colors.focus-ring} on {colors.bg-hover} min 3"
  focus-selected: "{colors.focus-ring} on {colors.accent-subtle-bg} min 3"
  focus-neutral-bg: "{colors.focus-ring} on {colors.neutral-bg} min 3"
  focus-info-bg: "{colors.focus-ring} on {colors.info-bg} min 3"
  focus-success-bg: "{colors.focus-ring} on {colors.success-bg} min 3"
  focus-warning-bg: "{colors.focus-ring} on {colors.warning-bg} min 3"
  focus-danger-bg: "{colors.focus-ring} on {colors.danger-bg} min 3"
  accent-canvas: "{colors.accent} on {colors.bg-canvas} min 3"
  accent-subtle: "{colors.accent} on {colors.bg-subtle} min 3"
  accent-selected: "{colors.accent} on {colors.accent-subtle-bg} min 3"
  data-bar-track: "{colors.data-bar} on {colors.data-track} min 3"
  data-positive-track: "{colors.data-positive} on {colors.data-track} min 3"
  data-caution-track: "{colors.data-caution} on {colors.data-track} min 3"
  data-negative-track: "{colors.data-negative} on {colors.data-track} min 3"
  status-icon-success: "{colors.success-text} on {colors.success-bg} min 3"
  status-icon-warning: "{colors.warning-text} on {colors.warning-bg} min 3"
  status-icon-danger: "{colors.danger-text} on {colors.danger-bg} min 3"
  status-icon-info: "{colors.info-text} on {colors.info-bg} min 3"
  status-icon-neutral: "{colors.neutral-text} on {colors.neutral-bg} min 3"
  disabled-text: "exempt {colors.text-disabled} on {colors.bg-disabled}: WCAG 1.4.3 exempts inactive components; the reason for disabling is shown as normal text (09 §3.10)"
  hairline: "exempt {colors.border} on {colors.bg-canvas}: decorative; cards and dividers are not controls (WCAG 1.4.11 covers components and states)"
  border-strong: "exempt {colors.border-strong} on {colors.bg-canvas}: a secondary button is identified by its text label; W3C Understanding 1.4.11 says a control with visible text needs no visual boundary"
  status-border: "exempt {colors.warning-border} on {colors.warning-bg}: decorative; a chip is identified by its word and shape (UX-09)"
  watermark: "exempt {colors.watermark} on {colors.bg-canvas}: decorative; the page header carries the same words as text (09 §3.8, §10.4)"

media:
  # Overrides emitted into tokens.css. Keys are custom-property names without the leading dashes.
  tablet:
    layout-gutter: "{spacing.6}"
  touch:
    size-control-sm: "{sizes.control-touch}"
    size-control-md: "{sizes.control-touch}"
    size-control-lg: "{sizes.control-touch}"
    size-control-sm-padding-block: "{controls.control-touch.paddingBlock}"
    size-control-md-padding-block: "{controls.control-touch.paddingBlock}"
    size-control-lg-padding-block: "{controls.control-touch.paddingBlock}"
    size-field-sm-padding-block: "{controls.field-touch.paddingBlock}"
    size-field-md-padding-block: "{controls.field-touch.paddingBlock}"
    size-field-lg-padding-block: "{controls.field-touch.paddingBlock}"
    size-header-padding-block: "{controls.header-touch.paddingBlock}"
    text-field: "{typography.body.fontSize}"
    text-field-lh: "{typography.body.lineHeight}"
    text-page-title: "{typography.xl.fontSize}"
    text-page-title-lh: "{typography.xl.lineHeight}"
    text-page-title-tracking: "{typography.xl.letterSpacing}"
    layout-gutter: "{spacing.4}"
    layout-row-chart: "{layout.row-chart-touch}"
    layout-row-panel: "{layout.row-panel-touch}"
  print:
    color-border-subtle: "{colors.print-border}"
    color-text-link: "{colors.print-text}"
    color-text-link-hover: "{colors.print-text}"
    color-border: "{colors.print-border}"
    color-watermark: "{colors.watermark-print}"
    shadow-1: none
    shadow-2: none
    shadow-3: none
  reduced-motion:
    motion-fast: 0ms
    motion-base: 0ms
    motion-slow: 0ms
    motion-spin: 0ms
---

## Overview

This is the design system for an internal performance management system (PMS): about 87 pilot users, growing to about 500. People use it to record check-ins, write reviews, rate, acknowledge, and oversee completion. The screens are lists, tables and forms, read closely and often (09 §2, §5).

The system is built for **calm, dense, consistent** work. The canvas is white (`{colors.bg-canvas}`), text is near-black ink (`{colors.text}`, `#171717`, never pure black), and everything else is a true-grey ladder. There is **one chromatic accent**, brand blue (`{colors.accent}`, `#106CF7`), taken from the brand homepage. It fills the one primary button in a view, draws the focus ring, marks the current and selected item, and fills data bars. It is never a text colour: links and accent text use the darker step `{colors.text-link}` (`#0B5BD6`), because `#106CF7` falls below 4.5:1 on any surface other than pure white.

Status is a word plus a shape, never colour alone (UX-09). Ratings are never coloured by level (09 §9.3). There are no tooltips, no charts beyond CSS bars, no gradients and no icon-only buttons.

**Key characteristics:**
- One accent, used sparingly: **one filled primary button per view**.
- A cool slate neutral ladder from `{colors.bg-subtle}` (`#F6F7F9`, the page canvas the white cards lift off) to `{colors.text}` (`#101828`).
- One self-hosted variable sans (Manrope) at two weights only: 400 for nearly everything, headings included, and 500 for the few figures and labels that must stand out. Hierarchy is size and ink opacity, never weight. Tabular numerals for every number.
- A 4 px grid with 2 px half-steps. Control heights 32 · 36 (default) · 40 on desktop, and 44 below 600 px.
- Soft 8 px controls and 12 px cards; pills only for chips. Radii nest concentrically (outer = inner + inset).
- Cards lift off the tinted canvas by a very soft shadow and a quiet edge (`{colors.border-subtle}`); bigger shadows are for things that float. The headline figures of a page are one `KpiStrip` card, not a row of tiles.
- Zero layout shift (the bar is CLS 0.000; see the layout-shift chapter).
- Every rule is checkable: `build_tokens.py` fails the build if a contrast pair, a nested radius, a control height, the grid or a component reference breaks.

## Colors

> **Sources:** brand blue and its darker steps are measured from the brand homepage (local copy, parsed as data). Status text and backgrounds keep the pairs 09 §11.2 measured. Every ratio below is computed by `build_tokens.py` check (a); none is estimated.

### Brand blue
- **Brand blue** (`{colors.blue-600}`, `#106CF7`): the homepage's call-to-action fill (with white text) and icon stroke, 28 uses. Here: `{colors.accent}`, `{colors.focus-ring}`, `{colors.data-bar}`. White text on it: 4.65:1.
- **Blue 700** (`{colors.blue-700}`, `#0B5BD6`): the homepage's call-to-action hover. Here: `{colors.accent-hover}`, `{colors.text-link}`, `{colors.info-text}`. 6.03:1 on white; at least 4.88:1 on every tinted surface it can sit on.
- **Blue 800** (`{colors.blue-800}`, `#0B5092`): the homepage's theme colour. Here: `{colors.accent-pressed}`, `{colors.text-link-hover}`. 8.14:1 on white.
- **Blue 50** (`{colors.blue-50}`, `#ECF3FE`): derived, `color-mix(in srgb, #106CF7 8%, #FFFFFF)`. Here: `{colors.accent-subtle-bg}` (selected rows, the current segment) and `{colors.info-bg}`.
- **Blue 100** (`{colors.blue-100}`, `#DEE8F8`): the homepage's pale tint. Here: `{colors.info-border}` only.

The homepage's periwinkle (`#B4C5FF`) and mint (`#92FDE7`) appear there on dark surfaces only. They have **no role** here.

### Neutrals (true greys)
| Token | Value | Job |
|---|---|---|
| `{colors.text}` | `#171717` | All body text, headings and values |
| `{colors.text-muted}` | `#5C5C5C` | Help text, metadata, placeholders, table header labels |
| `{colors.text-disabled}` | `#A3A3A3` | Disabled button labels only (exempt from 1.4.3; the reason is always shown as normal text) |
| `{colors.bg-canvas}` | `#FFFFFF` | Page, cards, inputs, popovers, dialogs |
| `{colors.bg-subtle}` | `#FAFAFA` | Side panels, table header rows |
| `{colors.bg-hover}` | `#F4F4F4` | Hover on rows, menu items and quiet buttons |
| `{colors.bg-pressed}` | `#E5E5E5` | Pressed quiet and secondary buttons |
| `{colors.border}` | `#E5E5E5` | Hairlines: cards, dividers, table rules (decorative) |
| `{colors.border-strong}` | `#D4D4D4` | Secondary-button border, the table header's bottom rule |
| `{colors.border-control}` | `#858585` | Input, select and checkbox boundaries: at least 3.30:1 on every surface (WCAG 1.4.11) |

### Status
Each status has `-text`, `-bg` and `-border`. Text is at least 5.40:1 on its own background and 5.92:1 on white.

| Status | Text | Background | Border | Used for |
|---|---|---|---|---|
| Success | `#16702F` | `#E6F4EA` | `#A8CCB2` | Completed states |
| Warning | `#8A5A00` | `#FFF4D6` | `#DCC696` | Overdue (△), warn-mode guardrails, pauses |
| Danger | `#B42318` | `#FDECEA` | `#E7B0AB` | Errors, blocking guardrails, destructive confirmations |
| Info | `#0B5BD6` | `#ECF3FE` | `#DEE8F8` | Information banners, the "Visible to" line |
| Neutral | `#171717` | `#F4F4F4` | `#E5E5E5` | Most status chips, "In progress" |

### Overlays, watermark and print
- `{colors.scrim}`: ink at 40%, behind modal dialogs.
- `{colors.watermark}`: ink at 8% on screen; `{colors.watermark-print}` (12%) replaces it in print. Muted text stays at least 5.21:1 over it. This replaces 09 §11.2's `--watermark`.
- Print: links become ink, and hairlines become `{colors.print-border}`, because `#E5E5E5` disappears on many printers *(inferred)*.

## Typography

### Font family
One self-hosted variable sans, **Manrope** (SIL Open Font License 1.1), vendored in `design/fonts/manrope/`. Two files, both `font-family: "Manrope"` at weights 200 to 800: the latin file (preloaded) and the latin-ext file, which holds ₹ and loads only where a character in its range is used. `font-display: swap`. Next in the stack is `Manrope Fallback`, a local system face with its size and vertical metrics adjusted to match Manrope, so the swap moves nothing; then 09's system stack: `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`. The product uses two weights, 400 and 500, as the tokens `{font.weight-regular}` and `{font.weight-medium}`; no component sets a weight any other way. Manrope has no arrow glyphs, so a change is drawn with the kit's SVG icons.

Code, IDs and case references use the system mono stack (`{font.mono}`). No mono web font.

### Hierarchy
| Style | Size / line-height | Weight | Tracking | Use |
|---|---|---|---|---|
| `{typography.page-title}` | 24/32 (20/28 below 600 px) | 500 | −0.24px | The page's one h1 |
| `{typography.section-title}` | 18/28 | 500 | 0 | h2 sections; dialog titles |
| `{typography.card-title}` | 16/24 | 500 | 0 | h3: card and panel titles |
| `{typography.body}` | 16/24 | 400 | 0 | Long-form reading: guides, record content, released reviews |
| `{typography.ui}` | 14/20 | 400 | 0 | The UI default: table cells, lists, menus |
| `{typography.label}` | 14/20 | 500 | 0 | Field labels, table headers, navigation items |
| `{typography.control}` | 14/20 | 400 | 0 | Labels on buttons, select triggers, menu items and filters (buttons add weight 500); 14 at every width |
| `{typography.field}` | 14/20 (16/24 below 600 px) | 400 | 0 | The text you type in a field: inputs, text areas, search, number, combo box and date fields |
| `{typography.help}` | 13/20 | 400 | 0 | Help and guidance under fields, metadata lines |
| `{typography.caption}` | 12/16 | 400 | 0 | "Data as of" stamps, counters, footnotes |
| `{typography.chip}` | 12/16 | 500 | 0 | Status chips and badges |
| `{typography.figure}` | 20/28 | 500 | 0 | Summary-tile figures, tabular |
| `{typography.code}` | 13/20 mono | 400 | 0 | IDs, case references, technical values |

There is no 30/36 step: no v1 screen needs text above 24 px (build only what is required). Add one when a screen does (11 §17).

### Principles
- **Two weights.** 400 and 500. Headings are 500, never heavier. 600 needs a written reason.
- **Negative tracking only on large sizes:** −0.01em at 24 px and −0.015em at 30 px. Smaller sizes use the font's own spacing.
- **Tabular numerals** (`font-variant-numeric: var(--font-numeric)`) for tables, scores, counts, dates and times. Numbers use en-IN grouping (59,00,000; 09 §9.4).
- **Field text is 16 px below 600 px.** The text you type in a field (`--text-field`) is 16 px on phones because iOS Safari zooms into inputs with smaller text *(unverified)*; 16 px also suits thumbs. Control labels (buttons, select triggers, menu items, filters; `--text-control`) stay 14 px at every width: 16 px is only for long text people read (ui-standards 1.3, 1.5).

## Layout

### Spacing system
- **Base:** a 4 px grid with a 2 px half-step. The token name × 4 = px.
- **Tokens:** `{spacing.0-5}` 2 · `{spacing.1}` 4 · `{spacing.1-5}` 6 · `{spacing.2}` 8 · `{spacing.3}` 12 · `{spacing.4}` 16 · `{spacing.5}` 20 · `{spacing.6}` 24 · `{spacing.8}` 32 · `{spacing.10}` 40 · `{spacing.12}` 48 · `{spacing.16}` 64.
- **The ladder:** a gap inside a group is smaller than the gap between groups, which is smaller than the container's padding. Checked by (f).

| Where | Inside a group | Between groups | Container padding |
|---|---|---|---|
| Page form | label↔control 6 | field↔field 16 · fieldset↔fieldset 24 | page sections 32 apart |
| Card | items 8 | groups 16 | 20 |
| Dialog | label↔control 6 | fields 16 | 24 |
| Banner | text↔action 8 | — | 12 block · 16 inline |
| Table cell | icon↔text 6 | — | 12 inline |
| Toolbar | controls 8 | filter groups 16 | — (sits on the page) |

### App shell and grid
- **Top bar**, not a sidebar (09 §3.1, W-01): `{layout.header-height}` 56 px min-height, full width, sticky. Product name, navigation, search, Help, person menu.
- **Content:** at most `{layout.content-max}` (1280 px) wide, centred, with `{layout.gutter}` each side: 32 px from 1024 px, 24 px from 600 px, 16 px below.
- **Side panel:** `{layout.side-panel-width}` (320 px) at 1024 px and up, beside the main column, for the guide, the last check-in and the evidence panel (09 §10.5). Below 1024 px it becomes disclosures above the form.
- **Reading measure:** `{layout.measure}` (640 px) for long-form text (SCR-09).
- **Page anatomy:** page header (title, meta line, status at the end) → toolbar (filters) → content → optional side panel. Header to toolbar 16, toolbar to content 16, sections 32.

### Whitespace philosophy
Density comes from tight, consistent steps, not from removing space. Tables use 40 px rows (32 px compact, 48 px when a row holds a control). The white canvas is the background; grouping comes from spacing and hairlines, not from tinted bands.

## Elevation & Depth

| Level | Treatment | Use |
|---|---|---|
| `{elevation.shadow-0}` | Flat, with a 1 px `{colors.border}` hairline | Cards, table containers, side panels |
| `{elevation.shadow-1}` | `0 1px 3px rgba(0,0,0,0.06)` | Sticky header and the fixed action bar, when content scrolls under them (the action bar is fixed to the window's bottom at every width: AG-00, 5 Dec 2026; 11 §11.7 had it sticky) |
| `{elevation.shadow-2}` | `0 8px 24px rgba(0,0,0,0.08)` | Popovers, menus, listboxes |
| `{elevation.shadow-3}` | `0 16px 48px rgba(0,0,0,0.12)` | Modal dialogs |

Z-index: `{z.base}` 0 · `{z.sticky}` 10 · `{z.banner}` 20 · `{z.dialog}` 30 · `{z.popover}` 40 · `{z.skiplink}` 50. An overlay opened from another stacks above it, so a Menu, Select or ComboBox popover inside a dialog renders above the dialog (AG-00, 5 Dec 2026; 11 §7.3 had popover 30 and dialog 40).

There is no decorative depth: no gradients, glows or atmospheric backgrounds.

## Shapes

### Border radius scale
| Token | Value | Use |
|---|---|---|
| `{rounded.0}` | 0 | Full-width banners, table cells |
| `{rounded.2}` | 2 | Text links (focus ring curve); the concentric floor |
| `{rounded.4}` | 4 | `{rounded.checkbox}`; segments; buttons inside inputs |
| `{rounded.6}` | 6 | `{rounded.control}`: buttons, inputs, selects; menu items |
| `{rounded.8}` | 8 | Inset panels; inline alerts |
| `{rounded.10}` | 10 | `{rounded.popover}`: menus, popovers, listboxes |
| `{rounded.12}` | 12 | `{rounded.card}`: cards, panels, table containers |
| `{rounded.16}` | 16 | `{rounded.dialog}` |
| `{rounded.full}` | 9999px | `{rounded.chip}`: chips and badges only; radios. **Never buttons.** |

### The concentric rule
`r_inner = r_outer − inset`, where the inset is the container's border plus its padding. It applies when the inset is smaller than `r_outer`, with a 2 px floor; otherwise the child keeps its own radius. Every allowed pair lands on a token, and check (b) proves it:

| Container › child | r_outer | Inset | r_inner |
|---|---|---|---|
| Popover › menu item or option | 10 | 4 | 6 |
| Card › inset panel | 12 | 4 | 8 |
| Card › content at its padding | 12 | 20 | own radius |
| Segmented control › segment | 6 | 2 | 4 |
| Input › inline button | 6 | 2 | 4 |
| Dialog › inset panel at its padding | 16 | 24 | own (8) |
| Table container › header cells | 12 | 1 (flush) | none: the container clips |
| Focus ring (outward, 2 px offset) | r | −2 | r + 2: 6→8, 4→6, 2→4 |
| Input › inline chip (later: multi-select only) | 6 | 2 | 4 (a tag, not a pill) |

Focus rings go outward everywhere in v1, including on menu items (6 + 2 = 8). D92 proposes drawing the ring 2 px inside menu items and listbox options instead (6 − 2 = 4), because the scrolling list clips an outward ring; it is not in force until decided.

**Implementation.** A container that hosts concentric children sets `--nest-r` and `--nest-inset`, and pads by `calc(var(--nest-inset) - var(--size-border))` so the inset, measured from its outer edge, is exactly the token. Each concentric child uses `border-radius: max(var(--radius-2), calc(var(--nest-r) - var(--nest-inset)))`.

### Squircles
`corner-shape: squircle` is supported in Chrome and Edge 139+, Safari 27.3+ and Firefox 164+, and MDN marks it "Limited availability" (checked 4 Dec 2026; 11 §6.4). NFR-20 still includes browser versions without it, so v1 stays `{shape.corner}` = `round`. The radius maths is the same for both shapes. Switching is one value: set `{shape.squircle-when-supported}` to `"on"` and rebuild. The generator then emits `@supports (corner-shape: squircle) { :root { --corner-shape: squircle; } }`, which it writes commented out while the flag is off (D93). Never edit tokens.css by hand.

## Components

Only the core controls are specified here. The full inventory, with variants and states, is the component chapter's.

### Buttons
**`button-primary`**: `{colors.accent}` fill, `{colors.on-accent}` text (4.65:1), `{typography.control}` at weight 500, `{rounded.control}`, min-height `{sizes.control-md}`, padding 7 × 16. Hover `{colors.accent-hover}`; pressed `{colors.accent-pressed}`. **One per view.**

**`button-secondary`**: `{colors.bg-canvas}`, `{colors.text}`, a `{colors.border-strong}` hairline, the same shape. The default for every other action.

**`button-quiet`**: no fill and no visible border (a transparent 1 px border keeps the height equation). `{colors.bg-hover}` on hover. For low-emphasis actions in rows and panels ("Copy", "Dismiss").

**`button-danger`** *(proposed for the design reviewer, 5 Dec 2026)*: `{colors.bg-canvas}`, `{colors.danger-text}` text (6.57:1), a `{colors.danger-border}` hairline, the same shape. Hover and pressed `{colors.danger-bg}` (5.74:1); the pressed border turns `{colors.danger-text}`. Outlined, because a filled danger button is 11 §17's "Later". For destructive actions only: kill switch, end delegation, revoke (CMP-01).

### Inputs and forms
**`text-input`**: `{colors.bg-canvas}`, `{colors.text}`, a `{colors.border-control}` hairline (3.30:1 or better), `{rounded.control}`, min-height `{sizes.control-md}`, padding 7 × 12. On focus the border turns `{colors.accent}` and the focus ring appears. Placeholders use `{colors.text-muted}`; they never replace a label.

**`checkbox`**: 16 px box, `{rounded.checkbox}`, `{colors.border-control}` border; checked fills `{colors.accent}` with an `{colors.on-accent}` mark; 8 px to its label. The label is part of the target.

### Chips
**`chip`**: 24 px min-height, `{rounded.chip}`, `{typography.chip}`, padding 3 × 8, a 16 px status shape 6 px before the word. Neutral by default (`{colors.neutral-bg}`).

### Containers
**`card`**: `{colors.bg-canvas}`, `{colors.border}` hairline, `{rounded.card}`, padding `{spacing.5}`, `{elevation.shadow-0}`.

**`popover`**: `{rounded.popover}`, inset 4 (3 px padding inside the 1 px border), `{elevation.shadow-2}`, `{z.popover}`. Menus and listboxes.

**`dialog`**: `{rounded.dialog}`, padding `{spacing.6}`, `{elevation.shadow-3}`, `{z.dialog}`, on `{colors.scrim}`.

**`table-container`**: a card that clips its native `<table>` and scrolls it inside its own region (UX-28). Header row `{colors.bg-subtle}` in `{typography.label}`; rows `{sizes.row-regular}` (40) or `{sizes.row-compact}` (32); a row that holds a control (a select or an sm button) is `{sizes.row-control}` (48). Cells are `vertical-align: middle`, and the row height is a minimum, so wrapped text grows the row instead of being cut.

## Do's and Don'ts

### Do
- Use one filled primary button per view. Everything else is secondary or quiet.
- Use `{colors.text-link}` (`#0B5BD6`) for links and any accent-coloured text.
- Show every status as a word plus a shape (UX-09), from the vocabulary in 09 §3.5.
- Use tabular numerals for every number, with en-IN grouping.
- Let components read semantic tokens only. Primitives belong to the token file.
- Size containers with `min-height` and line-height tokens, so text can grow (WCAG 1.4.12).
- Nest radii by the concentric rule; never guess an inner radius.

### Don't
- Don't use `#106CF7` as a text colour. It is below 4.5:1 on every surface except pure white.
- Don't colour ratings, scores or 9-box cells by level (09 §9.3).
- Don't use mint or periwinkle, gradients, glows or pill-shaped buttons.
- Don't use weight 600 or above without a written reason.
- Don't hide information in tooltips or behind hover (WCAG 1.4.13), and don't make an icon-only button.
- Don't animate layout properties (width, height, top, margin). Animate opacity and transform only.
- Don't set fixed heights on text boxes, or truncate text that matters.

## Responsive Behavior

### Breakpoints
| Name | Width | Key changes |
|---|---|---|
| Desktop | 1024 px and up | Two columns where a side panel helps (check-in editor, rating form, pod week); gutter 32 |
| Tablet | 600–1023 px | One column; side panels become disclosures above the form; gutter 24 |
| Mobile | 360–599 px | One column; navigation in a "Menu" button; lists become cards; the action bar fixed to the window's bottom, as at every width; every control 44 px; field text (what you type) 16 px so iOS Safari does not zoom, control labels stay 14 px; page title 20/28; gutter 16 |

Media queries use the literal values `599.98px` and `1023.98px`; custom properties can't be used inside a media query. The `--breakpoint-*` tokens exist for scripts.

### Touch targets
- Below 600 px, `--size-control-sm`, `-md` and `-lg` all become `{sizes.control-touch}` (44 px) in tokens.css, so components need no media queries of their own.
- Every target is at least 24 × 24 px at every width (WCAG 2.5.8, UX-27).

### Collapsing strategy
- Tables scroll inside their own labelled region (WCAG 1.4.10 allows this for two-dimensional data); lists become stacked cards (09 §10.5).
- Nothing reflows after load: space for async content is reserved (see the layout-shift chapter).

## Iteration Guide

1. **Change values here, nowhere else.** The front matter is the single source of truth. Then run `python3 -I build_tokens.py DESIGN.md . --tables-dir <work folder>`. It rewrites tokens.css and fails if any check breaks.
2. **Never edit tokens.css by hand.** It says so at the top.
3. **Extensions to the base format** (each documented above): `font`, `shape`, `sizes`, `icons`, `controls` (height equations), `elevation`, `z`, `motion`, `layout`, `breakpoints`, `nesting` (allowed container × inset pairs), `ladder` (spacing order), `derivations` (colour steps as `color-mix`), `contrast_pairs` and `media` (overrides for tablet, touch, print and reduced motion).
4. **Adding a colour:** add the primitive only if a semantic token uses it (the build fails on unused primitives). Add the semantic token, then every surface it can sit on to `contrast_pairs`.
5. **Adding a container that nests rounded children:** add the pair to `nesting`. The build fails unless the result lands on a radius token.
6. **Adding a control size:** add it to `controls` with a declared padding-block. The build fails unless the height adds up.
7. **Every token cites the screen, rule or decision that needs it.** Anything else goes under "Later, build only if required".
8. Keep the accent scarce: one filled primary button per view.
