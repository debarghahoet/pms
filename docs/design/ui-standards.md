# UI standards

Every screen and component follows these rules. Where this file and `dashboard-ux-analysis.md` disagree, this file wins; `voice-and-tone.md` covers the words. Each rule says how it is checked:

- **lint**: stylelint or eslint fails the build;
- **test**: a unit or layout test fails;
- **review**: whoever checks the screenshot compares it with the rule before the screen ships.

When the owner corrects a screen, the correction becomes a rule here before the fix is made, so it applies everywhere and not only to the screen that prompted it.

## The outcome

The owner's feedback during the optimization run (9–10 Dec 2026) points one way. The product is a calm, dense dashboard that can be read at a glance:

- hierarchy comes from size, ink and space, never from weight, decoration or repetition;
- each kind of thing has one look everywhere, and things of different rank never look alike;
- each card answers one question;
- nothing is said twice;
- numbers and charts get the attention, and the frame around them stays quiet.

Five checks before anything ships:

1. **Squint.** Blur the screenshot. The groups must still show, from spacing alone.
2. **One look.** Two things of the same kind look the same. A header and a list item never look alike.
3. **Count.** One main number or one chart per card. At most three text sizes in a card and two in a list row.
4. **Repeat.** No fact, label or action appears twice on screen at once.
5. **Real screen.** With demo data, the screen looks like a product in daily use, not a test page.

## 1. Type

| Rule | Check |
|---|---|
| 1.1 One family, Manrope, set only through the type tokens. | lint |
| 1.2 Weight 400 everywhere. 500 only for a KPI tile's value. Nothing heavier, and headings are never bold. The current navigation item is shown by its tint and bar, not by weight, because a weight change would shift the label's width. | lint, test |
| 1.3 Sizes come from this scale only. 16 is for long text people read, such as feedback and notes. 18 and 24 are not used on screens. | lint |
| 1.4 Three inks: `--color-text` for values and titles; `--color-text-muted` for labels, meta lines and secondary text; `--color-text-faint` for axis ticks, placeholders and disabled text. A label is never darker than the value it labels. | review |
| 1.5 A list row uses at most two sizes and two inks. A card uses at most three sizes. | review |
| 1.6 Numbers use tabular figures. A unit (%, pts, ₹) is smaller and sits on the number's baseline. It is muted, unless the value carries a status colour (see the status numbers rule in section 4); then it takes the same colour. | test |
| 1.7 Titles, table headers, chips and buttons stay on one line. Overflow fades out at the edge, and the full text is still available as the element's accessible name (and its link or button text for screen readers). | test |

| Size | Token | Used for |
|---|---|---|
| 12 | `--text-xs` | meta lines, axis labels, table headers, chip text |
| 13 | `--text-sm` | secondary text in rows, helper text |
| 14 | `--text-ui` | default UI text, list and table primary text, controls |
| 15 | `--text-md` | card titles |
| 20 | `--text-xl` | section titles, drawer titles |
| 28 | `--text-3xl` | page title |
| 36 | `--text-4xl` | KPI tile values |

## 2. Spacing is hierarchy

Grouping reads from space before colour or lines. Each level's gap is strictly larger than the gap inside it, and no gap is used at two levels. **test** (the ladder test reads the tokens each kit style uses).

| Level | Gap | Token |
|---|---|---|
| Lines of one item (title to meta line, label to value) | 4 | `--space-1` |
| Inside one item (icon to label, value to unit, avatar to name) | 8 | `--space-2` |
| Items in a list or card (rows, fields, legend entries) | 12 | `--space-3` |
| Card header to card body | 16 | `--space-4` |
| Card padding, the same for every card | 20 | `--space-5` |
| Cards in a grid. Never less than the card padding, so cards never sit closer to each other than to their own content | 20 | `--space-5` |
| Page header to toolbar to content, and between page sections | 32 | `--space-8` |

- Don't draw a line where space already separates. Lines are kept only between table rows and under a sticky header that content scrolls beneath. **review**
- Controls in one toolbar sit 8 apart; the toolbar's two ends are pushed apart. **review**

## 3. Layout

| Rule | Check |
|---|---|
| 3.1 Every page has the same parts, in this order: the page header (title on the left, at most one main action on the right, the purpose line under the title); the toolbar (view switch on the left, filters on the right, one row); the screen's job (5.8); then the summary figures (the optional KPI strip, at most four tiles), except where the figures are the job (Insights). Amended by the owner's rule of 17 Dec (5.8). | review |
| 3.1a A list-wide action ("Mark all read", "Clear all") sits on the list's view-switch row, at its end, as a quiet button (never a filled one: the Button row below), on the same line as the switch at every width, 390 included (the owner's rule of 21 Dec): switch at the start, action at the end, never stacked under the description or the header. The row never wraps and the action never takes a row of its own; below 600 the action keeps its words and the row is the same one line. Page-header actions are for creating things (3.1, Button). The same row is used inside a popover and on a page. | review (every page with a view switch and a list-wide action; the notifications list at 390) |
| 3.2 A 12-column grid. Cards span 3, 4, 6, 8 or 12 columns. At most three cards in a row at 1440 wide. | review |
| 3.3 Cards in a row share one height, set by a token for each row type. Content that does not fit scrolls in a ScrollArea or pages inside the card; the card never grows. | test |
| 3.4 A fixed-height card of stacked rows spreads them with space-between: top row at the top, bottom row at the bottom, the value centred. Value baselines and bottom rows line up across a strip, with or without a unit. | test |
| 3.5 At 1440×900 the page header, toolbar and the first row of the screen's job (5.8) fit without scrolling. | test |
| 3.5a The owner's rule (17 Dec): pages use the screen's width. Dashboards and lists fill the window beside the sidebar at every width, keeping only the page gutters, so a wide screen (1920×1080, 2560×1440) shows no empty band beside the content; the top bar follows the same width. Forms and reading pages keep the 640 measure. This replaces the 1280 content maximum (DESIGN.md `layout.content-max`). | test (at 1920×1080 and 2560×1440 the content box ends one gutter from the window's end) |
| 3.6 Filters are compact selects in the toolbar, with the label inside the control ("Period: Current"). A label is never stacked above. More than three filters go behind one "Filters" button. | review |
| 3.7 No native scrollbars. Every scrolling area is the kit's ScrollArea, and `overflow: auto` or `scroll` appears only in its styles. Dialogs, popovers, the tour, tabs that overflow, and the forms in drawers use it too. | lint |
| 3.7a The ScrollArea's look: a 4 thumb, inset 4 from the edge, fully rounded, in ink at 20%. There is no track. It shows while the content scrolls and fades out 800 ms after; it never appears on hover. At rest, a soft fade at the edge signals that there is more content. | test |
| 3.7a-1 The owner's rule (17 Dec): the page always scrolls under the pointer. A wheel or trackpad over any card, list or strip scrolls the page, unless that box can still scroll the same way itself; once it reaches its end, the next scroll moves the page. A box that does not overflow, and a sideways strip under a vertical scroll, never hold the scroll. | test (wheel over every card on every signed-in screen at 1440 and 360 moves the page) |
| 3.7b The sidebar fits without scrolling at 1440×800 and taller. It scrolls only on shorter screens. | test |
| 3.7c The sidebar holds navigation only. The guided tours and Help live in the person menu. It opens and closes by a click: in the pill, the mark itself is the "Open sidebar" button; in the open panel, a "Close sidebar" icon button sits beside the mark. | review |
| 3.7d The owner's rule (13 Dec): closed, the sidebar is a floating pill, not a strip from top to bottom. From 1024 px the pill sits 12 from the window's top and start edges, 56 wide, as tall as what it holds (never the window's height), fully rounded (radius 28), on the surface colour with a 1 border and `--shadow-1`. It holds the mark and the navigation icons as 40 round buttons with 8 padding around them, so the pill's radius is the buttons' 20 plus the 8 (nested radii). The page's content starts 32 (the gutter) after the pill's end edge. On a window too short for every icon, the icons scroll inside the pill (ScrollArea) and the pill stops 12 above the bottom edge. | test |
| 3.7e The owner's rule (13 Dec): the sidebar never opens on hover. Pointing at a navigation icon shows only its tooltip beside it. Pointing at or focusing the mark swaps it for the open-sidebar icon (a cross-fade on opacity, `--motion-fast`), which is the button's look while the pointer or focus is on it; its tooltip says "Open sidebar". A click opens the full sidebar: a panel from the top of the window to the bottom, 256 wide, with the mark, the product word, the close button and every item's label. The choice is remembered, and the first paint is already the remembered one. | test |
| 3.7f Opening and closing move by transform and opacity only (Motion, below): the panel slides in from the start edge while the pill fades out, and the page's content glides from its old start to its new one (its new place is set at once and it is drawn from the old place back to zero, so nothing is a layout shift). Closing runs the same way back, with the exit easing. | test |
| 3.8 Details live behind a click: a drawer for one item, an expanding row for a breakdown, a dialog only to confirm. The default view shows the summary. | review |
| 3.8a The notifications popover (the pilot, P12; owner, 21 Dec): the one sanctioned overlay for a list that belongs to a control is the kit's Popover holding a Dialog (react-aria): it is anchored to its trigger, opens out of it and in its direction, and is modal in behaviour. From the sidebar item it opens to the item's end side with its top edge level with the item (12 from it, the sidebar's flyout offset), 384 wide; from the phone bell it opens down from the bar, as wide as the bar, at most 80% of the screen's height. It holds, top to bottom: a header line (the title and "N unread"), one row with the Unread/All switch at the start and "Mark all read" at the end (3.1a), the list (five rows high, 56 each, scrolling inside it in the kit's ScrollArea, so the popover is one size whether it holds nothing or a hundred items), the pilot's empty state in the list's own box, and a foot with "See all" and, for an admin, "Run reminders now" (not in production) and a link to the Email settings. The loading state is the same boxes with bars in the rows. Focus moves into it as it opens, Tab stays in it, Esc and a press outside close it, and focus returns to the bell; opening a row goes to the thing, marks it read and closes the popover. A dialog is still only for confirming (3.8); this is a popover because the person never leaves the page they are on. **A notification's sentence is never cut** (owner, 21 Dec, at 390): it and the meta line under it wrap to as many lines as they need (1.7's fade does not apply to them); the row grows, the glyph, unread dot and chevron stay level with the first line, and the list's box keeps its size and scrolls. "Run reminders now" is the kit's secondary (bordered) button at the small size, never plain text. | test (Popover, bell: focus in and back, Esc, outside press, a row closes it, one size empty and full), review |
| 3.9 The bell (the pilot, P12; owner's rules of 21 Dec): the notifications are read in a popover that grows out of the bell, at every width; the page at `/notifications` is the secondary place ("See all", email links, the admin's Email settings). **Where the bell is.** From 1024 px it is the sidebar's Notifications item (a button, not a link): in the pill a 40 round button, in the open sidebar a full row with its label. Below 1024 px it is an icon button of the control size (44 below 600) in the top bar's end, after the state chip and before the person; the narrow menu panel keeps Notifications as a plain link to the page. **There is no top bar on a wide screen** for the bell's sake: the bar is drawn from 1024 px only when it has a state chip or search to hold, so the bell costs no 56 px. **The unread signal is a dot, not a number**: a solid accent disc drawn over the icon's top corner, out of flow, a third of the icon's size (`--size-icon-md` × 0.3, so well under half), with a 2 ring in the surface colour so it reads against the glyph; none for 0 and none while the count is unknown. It is the only mark on the bell, so it never outgrows the icon; its appearing moves and resizes nothing. The number lives where there is room: "N unread" in the popover's header and the page's header line, and in the control's accessible name ("Notifications, 3 unread"; "Notifications" when there are none), so colour is never the only signal. The bell's tooltip names it; the open popover is shown by the control's pressed fill. The stand-in in the loading frame (narrow only) is the bell's box, so the bar is the same size before and after the session. The count is read again on every route change and after any pilot write. | test (AppShell: no wide bar for actions, the dot's box and size from the icon, no dot for 0, the bell's name; RoleNav: the panel item), review |

## 4. One look for each kind of thing

### Icons have four roles, and each role has one look

| Role | Look | Where it may appear |
|---|---|---|
| **Card header** | A 32 square with `--radius-8`, accent tint, holding a 16 glyph in accent ink. | Only in a card's header, at most one per card, and optional. |
| **List item** | A bare 16 glyph with no tile and no fill, in muted ink. It takes the item's status colour when the item is urgent (amber when due, red when overdue). It lines up with the first line of text. | List rows and menu items. |
| **Inline** | A 14 or 16 glyph in the colour of the text beside it. | Inside buttons, links and chips. |
| **Person** | An avatar circle, 24 in rows and 32 in headers. | People only. |

- A tinted tile never appears inside a list, table or chip, so headers and items can never be confused. **test** (IconTile renders only in the Card header slot)
- A list does not repeat its card header's icon on every row. If every row would carry the same glyph, the rows carry none. **review**

### Component anatomy: one skeleton, variants made for one use

Each component has one skeleton. A variant changes what goes in a slot, never the skeleton. The field study behind this is in `dashboard-ux-analysis.md` §6a. **test** (each variant renders the same header slots)

| Component | Skeleton | Variants, each for one use |
|---|---|---|
| Card | Header: title (15) and an optional info icon whose tooltip gives the definition, on the left; on the right, in this order: a small view switch (two or three options), search or filter (table cards only), then an expand or overflow button. Below it the body, then an optional footer (pagination or "View all"). | KPI tile, chart card, table card, list card, bar list, summary row |
| KPI tile | Label (with an optional info icon); value; delta row. Optional sparkline along the bottom edge, at most 24 high. | Standard; with a sparkline |
| Chart card | A legend line above the plot: dot, label and each series' total. Faint dashed gridlines and 12 axis text in the chart-axis ink, the lightest grey that still reads at 4.5:1, so the frame stays quiet and every number on an axis is legible. | Area, bar, stacked bar, line |
| Table card | A header with search and a fixed filter set; sortable columns show a sort arrow. Rows as in the Table row below. | Standard; compact |
| Bar list | Label, thin bar, right-aligned number. At most five rows, then "View all". | — |
| Summary row | Up to six label-over-value columns; a column may hold an inline bar or sparkline. Used at the top of detail pages. | — |
| Empty card | Keeps its row height and never looks blank (owner, 14 Dec): a static placeholder of what will appear fills the body. A chart card shows a faint ghost of its chart type: dashed gridlines and one flat grey shape, with no axis values and no legend totals. A list or table card shows three grey placeholder rows in the row's shape. A KPI tile shows its label with "—". Over the placeholder, one muted line, centred at every width, says what will show here, plus at most one button when the person can fix it. The placeholder is neutral grey, never a status or series colour. It holds no digits, names or dates, never moves, is hidden from screen readers, and differs from the loading skeleton. An empty panel that stands in for a whole list (`PageEmpty`) is as tall as a table card's skeleton, its header and five rows, on every page. | Plain; actionable |

Rules:
- Definitions live in the info tooltip, never in a subtitle line. **review**
- A chart legend carries the totals, which are not repeated elsewhere in the card. **review**
- Deltas are coloured by meaning. Each metric declares whether up is good; its delta chip is green for a good change, red for a bad one, and neutral for none. **test**
- A KPI strip of more than four tiles scrolls sideways in a ScrollArea with a next arrow; tiles never shrink below their minimum width (`--layout-kpi-min`, 280). The arrows sit in a row above the tiles and never cover a figure. Below 600 px there are no arrows: the strip is swiped, and the next tile peeking in at the edge is the cue. **test**
- Below 600 wide every KPI strip scrolls sideways, one tile at a time, rather than stacking or squeezing. **test**
- A figure over nothing is not a zero. An average, rate or share of no items reads "—", with no unit and no colour, and its line says why ("No goals this quarter"). A count out of a total of zero shows the count alone, never "of 0". "0%" and "0 of 0" never appear. **test**
- One placeholder for "no value": the em dash "—", in tiles, tables and lists alike. The en dash "–" is only for ranges ("1–20 of 92", "Mon 1–Fri 5 Dec"). **review**
- A unit agrees with its number: "1 goal", "1 person", "2 goals". A unit word is never a fixed plural string; copy gives it as a function of the count. **review**
- Chart and table cards may expand into a full-width drawer, with the chart larger and its data as a table. **review**

### Other kinds

| Kind | The one look | Check |
|---|---|---|
| Card | Surface fill, `--radius-card`, 20 padding. Header: optional icon tile, a 15 title, then an overflow menu or one quiet action on the right. | test |
| KPI tile | A label with an optional sparkline, the value (36, weight 500), then a delta chip and its comparison text. Laid out with space-between (3.4). Every KPI strip on every page uses separate white tiles like Home's. There is no grey-track strip, no selected tile, and no accent bar beside a label. Tiles are not filters. | test |
| Chip | Tinted fill, text in the same hue, 24 high, 12 text and an optional 12 glyph. One status chip per item; a second chip only for a different fact not shown elsewhere in that item. | review |
| Button | One filled button per page, in the page header. Actions inside cards and rows are quiet: a ghost button, an icon button, or a menu item. Never a bordered button repeated in every card. A list-wide action is a quiet button on the list's switch row, at its end (3.1a). | review |
| List row | 44 high for one line, 56 for two. A leading list icon or avatar, a 14 primary line, a 12 muted meta line, and a trailing value or chevron. No borders between rows. At most 7 rows per card, then "View all". | test |
| Table | Built with the kit's DataTable. The header row is 12 muted text, one line, in sentence case. Rows are 44, or 32 when compact. Text, chips and dates are left-aligned. Numbers are right-aligned in tabular figures, with their header right-aligned too, so place values line up and can be compared down the column. Numeric columns sit at the right end of the table, after every text, chip and date column (only a trailing chevron or menu column may follow), so the right edge is shared on purpose and a right-aligned value never butts against a left-aligned neighbour. Fixed widths for each column type. The header stays visible in a ScrollArea. Pages of 10 or 25 rows sit in the footer. Clicking a row opens its drawer. | test |
| Table below 600 px | Each row becomes a card: the row header is its title, then one "label  value" line per column. The label column is as wide as the longest label, up to two fifths of the card, and a label breaks only between words, never inside one ("Assessment", not "Assess / ment"). Every value in a card starts at the same x. A value wraps rather than fading out. | test |
| Segmented control | A grey track with a white active pill, used for switching views. Tabs are not used for this. | review |
| Tabs | The owner's rule (10 Dec): every page's tabs look like the segmented control (Targets' "My targets / Team targets"): a grey track (radius 14, inset 4) holding 32 pills, the selected tab the white raised pill. No underlined tabs anywhere. The track is 40, and selecting changes colour and shadow only. | test |
| Guided tour | The owner's rule (10 Dec): the tour never jitters or shifts. The spotlight and card are placed by `translate` from a corner that never moves, so following a target or changing step is never a layout shift. The card keeps one size from step to step (every step's words share one cell), so its buttons never move. The owner's rule (13 Dec): the tour feels well animated. It starts with the dim fading in (`--motion-slow`), then the spotlight fades in on the first target and the card rises 8 into place as it fades in (`--motion-base`). On Back or Next, when the next target is on the same page, already in view and still, the card glides to its new place (translate, `--motion-slow`, `--motion-ease`) while the spotlight cross-fades from the old target to the new one (opacity); the words change inside the card as it moves (old words fade out, new words fade in, `--motion-fast`). When the next target needs a scroll or another page, the spotlight closes (the dim stays whole, and a page change does not cross-fade over it) and the card fades out at once; the page scrolls smoothly; both come back only when the next target has stopped moving, and they never point at a page that is still changing or jump twice. Finishing or skipping fades everything out together (`--motion-base`, exit easing). Under reduced motion every one of these is a cut. | test |
| Progress against pace | One bar: the fill shows achievement and a tick marks where the pace says it should be. Never two bars. | review |

### States: no hover states

The owner's rule (10 Dec): no hover states.

- Cards, KPI tiles, list rows, table rows and chart areas look the same whether or not the pointer is over them: no lift, shadow, ring, border, tint or accent bar. **lint** (no `:hover` rule in kit or screen styles, except the control exception below)
- Nothing appears only on hover. Every action is visible, or sits in a menu. **review**
- Controls (buttons, links, menu items, navigation items, segmented options) may darken their own fill or ink by one step on hover, so they read as clickable. They don't lift, gain a shadow, or change border or size. This is the only exception. **lint**
- Keyboard focus shows a 2 ring on `:focus-visible` only; that is for access, not hover. **test**
- The owner's rule (10 Dec): a focus ring is whole, and it sits on the edge of the thing it marks. **test** (a keyboard walk of every signed-in screen finds no ring cut by a box around it)
  - Nothing clips a ring. A row or navigation item that fills its list draws its ring inside itself (2, inset). A control inside a box that fades long text keeps its ring, because that box stops clipping while the control has focus. A vertical scroll area leaves 4 at its sides for rings (its view reaches into the padding around it, so nothing moves), a dialog leaves 4 above its first field and below its last, and a scroll area brings a focused control's ring, or its whole row, into view with it.
  - One ring for one target. Where a whole row is the target, the row shows the ring and the link inside it shows none.
  - A field's ring is on the field's own border and follows its radius, never on the input inside it.
  - The global ring sits in the base layer, and a component's own ring always beats it. Every built stylesheet opens with the layer order (`@layer reset, tokens, base, components;`). **test** (`check:spa`)
- Selected states live only in controls: the current navigation item, the active segment, checked rows. Content blocks are never shown as selected. **review**
- Chart tooltips and the crosshair on hover are data, not a hover state, and they stay. **review**

### Motion: one way to move for each kind of thing

The owner's rule (13 Dec): every animation is reviewed, and each one feels considered. Motion explains where something came from and where it went; it never decorates.

- Only `transform` and `opacity` animate. No width, height, inset, margin, padding, `clip-path`, colour or shadow transitions, except a control's one-step hover fill or ink (States, above), which is instant. **lint** (every `transition` and `animation` in kit and screen styles names only transform or opacity, or is a control's hover)
- Durations and easings are the motion tokens only: `--motion-fast` (120) for tooltips, icon swaps and words changing in place; `--motion-base` (160) for menus, popovers, selects, chips, tab indicators and messages; `--motion-slow` (200) for drawers, dialogs, the sidebar and the tour's moves. Entering uses `--motion-ease`; leaving uses `--motion-ease-exit` and the next shorter token, so leaving is quicker than arriving. **lint**
- Each kind of thing moves one way:
  - Tooltip: fades in beside its trigger, no movement; it fades out at once.
  - Menu, popover, select list and date picker: fades in and moves 4 from its trigger's side; it leaves by fading.
  - A panel that comes out of a control (the notifications popover, 3.8a): it grows from its trigger's corner, not from its own centre: its transform origin is the trigger's corner nearest it (the sidebar item's start edge and top; below 1024 px the bell's centre along the bar's lower edge), and it fades in from opacity 0 while scaling from 0.96 to 1 (`--motion-base`, `--motion-ease`). It leaves by fading at `--motion-fast` with `--motion-ease-exit`, with no scale. Transform and opacity only, and a cut under reduced motion (the tokens are 0). **test** (motionLint; the origin is set from the trigger)
  - Dialog: the scrim fades in; the dialog fades in and grows from 0.98 to 1.
  - Drawer: the scrim fades in; the drawer slides in from the end edge. Its steps change by a cross-fade with an 8 move in the direction of travel (Next from the end side, Back from the start side); its frame and buttons never move.
  - Sidebar: as in 3.7f.
  - Tabs and segmented controls: the selected mark glides from the old option to the new one.
  - Inline message and notice: fades in and rises 8; it leaves by fading.
  - A folded section ("More options"): its content appears at full size and fades in; nothing animates height.
  - Data arriving: the skeleton's boxes are the content's boxes, so the content only fades in (`--motion-fast`); KPI values count up once, on their first data.
  - Page change: the shell never moves; the new page's content fades in (`--motion-fast`).
  - The tour: as in its row under Other kinds.
- Nothing moves on its own: no loops, pulses or attention effects, except a spinner while something is busy. Nothing animates on a later visit to the same data. **review**
- Under reduced motion every duration is 0 (the tokens do this), count-ups show their final value, and every move above is a cut. **test**
- Motion never causes a layout shift: anything that moves is out of flow or moves by transform, and a page's layout is final on its first paint (CLS 0.000). **test**

### A separate variant for each use

The owner's rule (10 Dec): each use has its own component or named variant. One control is never stretched to cover two uses.

| Use | Component | Limits |
|---|---|---|
| Moving between sections of a page (My goals, Drafts, Team, Department, Company, Alignment) | `Tabs`: the segmented look (a grey track, the selected tab the white raised pill), as every page shows it | A fixed set chosen at build time, at most 7. Tabs that don't fit the width go into a "More" menu. |
| Switching how the same data is shown (line or bar; list or board) | `SegmentedControl` | Two to four fixed options, icons or one word each. Never data-driven. |
| Choosing a period from a series with no end (quarters, months, years, review cycles) | `PeriodPicker`: previous and next arrows around the current label ("‹ Q4 2026 ›"), which opens a menu. The menu lists periods grouped by year, newest first, has a "Current" shortcut and type-to-search. | Its width fits the label between 128 and 192, whatever the number of periods; a longer name fades out, and is whole in a tooltip and in the button's name. Never a row of segments. |
| Filtering a list (status, owner, type, department) | `FilterSelect`: a compact select, with its label inside ("Status: All"). The list starts with "All", ticks the current choice and scrolls in the ScrollArea. One component for short and long sets: from nine options it adds a type-ahead search field at the top (`searchable`, automatic), so 60 departments need no other control. Arrow keys move, Enter chooses, Escape closes. | At most three in a toolbar; more go behind "Filters". Any number of options, in one fixed-width trigger whose long choice fades out. Picking one *item* (a person) stays a `ComboBox`: a filter is a choice among a few kinds, not a record. |
| Searching a list by text | `SearchField`: one control high, the label inside as the empty field's words ("Search names and emails") with a search glyph and a clear button; its accessible name is the label. It never has a label line above it. | One per toolbar, with the filters in the toolbar's end slot, in one row. The caller debounces what it reads; the field shows what is typed at once. |
| Picking one item from data (a person, department, goal or parent goal) | `ComboBox` with search | Any number of items, loaded in pages. |

### Scale: design for any number

- Anything whose set comes from data (periods, people, departments, goals, cycles, entries) never shows every option inline. Only a fixed set chosen at build time, of at most 7, may be inline. Everything else uses a picker, a paged list, or a ScrollArea. **review**
- Every screen is also tested with large data, and with none: 40 quarters, 500 people, 60 departments, 200 goals, a goal tree 8 levels deep, names and titles 60 characters long, values of 7 digits, and zero items. Nothing leaves its box, no card grows, and long text ends in an ellipsis. **test**
- Groups of people show at most 5 avatars, then "+N". A 9-box cell shows the count and up to 3 avatars. **test**

### Colour carries meaning only

- Accent marks what is interactive, what is selected, and the main data series.
- Status colours follow the six families below and are never decoration. **review**
- **Status numbers carry their status colour** (the owner's rule, 10 Dec). Only the big value of a KPI tile is coloured, with its unit, in the same family as that state's chip (see the state colour map below). The label, the "of 6", the delta chip and the line below stay neutral. The text shades are `--green-700`, `--amber-700` and `--red-700` (or the tokens' text equivalents), which pass 3:1 contrast at 36. **test**
  | Tile | Colour of the value |
  |---|---|
  | On track, On pace, Ahead | green |
  | At risk, Behind pace, Entry due | amber |
  | Waiting for approval or another person's decision | purple, as the same state's chip |
  | Off track, Overdue | red |
  | An average (average progress, average achievement, goal progress, target achievement) | Compared with the share of the period gone: green within 10 points of it or ahead; amber 10 to 25 points behind; red more than 25 behind. This is the targets' pace rule (`PACE_MARGIN`, 10), plus a red band. |
  | Counts with no good or bad meaning (1:1s held, feedback received, people) | neutral ink |
  | Any count of 0, and any value before its period starts | neutral ink |
- **Every state has its own colour family and glyph** (the owner's rule, 10 Dec). A chip's colour tells what kind of state it is before the word is read. Within one column or one filter, two states share a colour only when they mean the same kind of thing. Each family also has its own glyph, so colour is never the only signal. Every chip gets its tone from one shared map in the SPA (`stateTone`), typed so that every state value in the contracts must have an entry. Screens never pick chip colours themselves. **test**

  | Family | Meaning | Hue (never the accent) | Glyph |
  |---|---|---|---|
  | Not started or ended | Nothing is happening, or it ended with no result | grey | dashed circle |
  | In progress | Live and moving | sky blue | half-filled circle |
  | Waiting on someone else | Someone else must act or decide | purple | hourglass |
  | Done or good | Finished well, or on track | green | check |
  | Needs attention | At risk, behind, due, or returned for changes | amber | triangle |
  | Problem | Off track, overdue, or failed | red | cross in a circle |

  | Where | Grey | Sky | Purple | Green | Amber | Red |
  |---|---|---|---|---|---|---|
  | Goal stage (approval) | Draft | | Waiting for approval | Approved | Returned | |
  | Goal state | Cancelled | Active | | Closed | | |
  | Goal and key result progress | | | | On track | At risk | Off track |
  | Key result | Cancelled | Active | | | | |
  | Target | Archived | Active | | | | |
  | Target pace | | | | Ahead, On pace | Behind, Entry due | Overdue |
  | 1:1 | Cancelled | Scheduled | | Completed | Action item due | Action item overdue |
  | Feedback request | Closed | Open | | Released | | |
  | Feedback reviewer | Declined | | Pending | Submitted | | |
  | Review cycle | Draft, Closed | Self review, Manager review | Calibration | Published | | |
  | A person's review | | Awaiting self review, Awaiting manager | In calibration | Published, Acknowledged | Your action needed | Overdue |
  | A grade, by its place in the scale (best first) | | Meets (the middle grade) | | Outstanding, Exceeds (the top two) | Partially meets (the one above the last) | Needs improvement (the last) |
  | Person | Deactivated | | Invited | Active | | |
  | Invitation email | Not set up | | | Sent | | Failed |
  | Pilot KPI rating | Not started | | | On track, Beyond expectations (Beyond is the strong, filled chip with a star) | | Off track |

- **A choice between states is a row of colour-coded status chips, never radio buttons** (the owner's rule, 21 Dec, for the manager's KPI rating). Each chip shows its glyph (its family's, or a strong state's own, such as Beyond expectations' star) and its word; all are the same width and one small control high (32; 44 below 600 px); the group is four across where the longest word fits in every chip (a container of 668 px or more) and two by two on a phone, and a word that still does not fit fades out at the chip's edge. The chosen chip fills with its family's colour (in forced colours, with the system highlight), and the group keeps radio-group semantics (arrow keys move, one focus ring). Where the rating is only read, it is the same chip, small, with the same glyph and colour, in the KPI tables and in the sign-in preview; its period never squeezes it (the period drops under the chip). The rating's colours come from the `pilotRating` entry of `stateTone`; a stronger shade of a family is the kit's `strong` chip, never a one-off style. **test**
- **A drag that changes who someone reports to is confirmed and undoable, and always has a non-drag route** (the owner's rule, 29 Dec, drag to move on the org tree). The drop writes nothing: a confirm dialog names both people and what changes, with a primary button (it destroys nothing) and a plain Keep; a refusal shows inside it. The success toast offers Undo, which puts the previous manager back. A row that can be dragged shows a handle, and only the handle starts the drag; the row that would take the drop is tinted and ringed inside itself, so no row moves. The same change stays in the row's menu ("Change reporting line"), and view-only shows no handle. **test**
- **A toast's action says what it undoes.** The button shows one word ("Undo") and its accessible name starts with that word and names the change ("Undo moving … under …"). **test**
- **One empty word for one field.** A value that is not there reads the same in the table and in the person's details ("Not set" for a company code). A row only some people have (a Keka check) is in their skeleton when the page already knows it will be there, so it does not arrive as a new line. **test**
- **A setting that is saved the moment it is chosen** (a mode, such as a department's own questions or the company's) **is a `RadioGroup`, never a `SegmentedControl`**: the choice shows where it is going while the write is on its way (its guidance line says "Switching…"), a second press is ignored until it lands, and in view-only mode the guidance line gives the reason. Going to the side that deletes something asks first. **review**
- **An irreversible delete asks first, and its failure is seen where the person is looking.** A confirm dialog has the consequence as its body, a `danger` button for the delete and a plain Keep; a refusal from the server is an `InlineMessage` inside the dialog (behind its scrim the drawer's message is not seen). **review**

- The 9-box uses three zones. Green: high/medium, high/high, medium/high. Amber: the diagonal (high/low, medium/medium, low/high). Red: medium/low, low/low, low/medium. Each cell has a light tint of its zone with a stronger border; the cell label is smaller and lighter than the count. **test**

## 5. Low cognitive load

| Rule | Check |
|---|---|
| 5.1 One question per card, and the title says what it is. | review |
| 5.2 One main number or chart per card, with at most one line of supporting text. | review |
| 5.3 No fact shown twice. "3 of 4" beside "75% of targets" is the same fact twice: keep one. | review |
| 5.4 Context is stated once. When every item on a screen shares a period, owner or unit, it is said once in the toolbar or header, not on each item. | review |
| 5.5 Actions are stated once. An action repeated on every card becomes a quiet icon, a hover action or a menu item. The page keeps one main action. | review |
| 5.6 Screens open on what most people need (their own items, the current period), with filters already set. | review |
| 5.7 Density limits at 1440 wide: up to four KPI tiles, three cards in a row, and seven rows per card. | review |
| 5.8 The owner's rule (17 Dec): each screen's purpose is apparent at first sight. Under the title, one muted line says what the screen is for, in the reader's words. The first block under the header is the screen's job (table below); summary figures that are not the job (averages, counts by state) come after it, never above it. | review (each screen at 1440×900 shows its job first) |

**5.8, screen by screen.**

| Screen | Its job | First under the header | Summary figures |
|---|---|---|---|
| Home | What needs you today | "Needs your attention", with "Up next" beside it | After them, with the charts |
| Goals (every view) | The goals to work on and update | The goals list | After the list |
| Targets (mine and team) | The targets to enter against, or to set and track | The targets list | After the list |
| 1:1s | The next conversations and their notes | The meetings list | After the list |
| Feedback (every tab) | The requests to answer, and what people said | The tab's list | After the list |
| Reviews: mine | My review and what to do next | My review cards | After them |
| Reviews: team | Whose review to write | The reviews table | After the table |
| Reviews: cycles | Running the review cycles | The cycles table | After the table |
| Calibration | Settling the grades | The 9-box and the reviews to calibrate | After them |
| My team | Who on my team needs a look | "Needs your attention", then the team table | After them |
| A person (My team, People) | How this person is doing | Their summary row (who they are), then their goals and targets | After them |
| People admin | Keeping the people list right | The people table | After the table |
| My tasks | What to do next | The task list | After the list |
| Insights | The organisation's figures | The figures: here the KPI tiles are the job | First |

## 6. Numbers and charts get the attention

- Chart cards have a one-line title and no subtitle unless it adds a fact. Legends are inline. Callouts stay inside the plot. Gridlines are faint and dashed; axis text is 12 in the chart-axis ink (4.5:1, never the decoration-only faint ink). **review**
- Sparklines show a trend only: no axes, at most 96×24, in the card's status colour. **review**
- Values shown must be the real values in their units. The database stores amounts in thousandths, and demo data must be written that way too. **test**

## 7. Screens for review and export

- Captures for design review use the staging demo data, at 1440×900, in the light theme.
- Captures leave out the "Staging — synthetic data" banner and the other `[data-staging-only]` nodes by taking them out of the page, not by hiding them: a hidden banner keeps the pill's offset, a layout no window has. The exporter fails a capture whose pill is not 12 from the top. The live staging site keeps the banner.
- Every finished screen, component and foundation is exported to `ui-screens/` as SVG with editable text (`<text>` and `<tspan>`). Run `npm run export:ui`.

## 8. Worked example: Targets

The Targets page before this standard broke rules 2, 3.4, 3.6, 4, 5.3, 5.4 and 5.5, and the Goals KPI strip broke 4 and 5.3. The changes:

- **Header and toolbar.** One "Add entry" button in the header opens a picker of targets. My targets / Team targets is a segmented control at the left of the toolbar. At the right are two compact selects with their labels inside ("Show: Active", "Status: All targets") and, last, the quarter as a `PeriodPicker`, as on Goals. The stacked "Show" and "Status" labels, the divider and the "Show breakdown" link go, and so does the breakdown row altogether: the KPI strip already says how many targets are on track, behind and due, so a second row would say the same fact twice (rule 5.3). Long lists page (8 cards or 10 rows), so the page never grows with the number of targets.
- **KPI strip.** The kit's KPI tiles, four of them, each with one value and one line: average achievement with its delta against pace, then on track, behind pace and entry due, each as "3 of 4". The "% of targets" lines go (rule 5.3). The underline bar goes.
- **Target cards.** The period is said once, in the toolbar's picker (rule 5.4); a card shows a period only when it is not that quarter. Each card has:
  - a title and one status chip on the first line;
  - the value "11.6 of 20" with achievement at the right;
  - one bar, with a pace tick, in place of the Achievement and Time gone bars;
  - a footer with "Last entry 1 Dec" (amber when an entry is due, replacing the "Entry due" chip) and a quiet add-entry icon button in place of the bordered button.
  - The sparkline stays, small, beside the value.
- **Goals KPI strip.** The same correction applies: separate white tiles, no selected first tile, no accent bar, and no "33% of goals" under "2 of 6".
- **Values.** "0.01 of 0.02" came from demo data written without the thousandths scale. Fix the demo data, and keep the test that an entry of 12 is shown as 12.
