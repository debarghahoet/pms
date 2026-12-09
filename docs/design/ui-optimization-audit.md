# UI optimization audit: screen heights, spacing and compact layouts

This document measures every main screen of the signed-in app so the next UI pass can cut scrolling and fix spacing with numbers. It changes no application code. The binding rules are in `docs/design/dashboard-ux-analysis.md` section 4 (especially rule 2, at most 7 cards above the fold at 1280 x 800; rule 5, spacing shows grouping; rule 6, the same thing looks the same everywhere; rule 25, zero layout shift). Spacing tokens are in `packages/ui/src/tokens.css`.

## How this was measured

- A local copy of the app (staging build, local database, synthetic seed of 92 people) was driven in a real browser at 1280 x 800 (desktop) and 390 x 844 (phone, touch emulation). Nothing remote was touched.
- Realistic data was created through the app's own API: 3 company objectives (2 to 3 key results each), 3 department objectives aligned to them, 9 individual objectives with progress updates, 7 targets with entries, 4 one-on-ones with talking points, action items and notes, 3 feedback requests with responses (one released) plus one piece of given feedback, and one review cycle for one department (37 people) moved to manager review with 3 manager assessments.
- Persona per screen is the one that sees the most there: the manager for Home, Goals, Targets (team), 1:1s, Feedback and Reviews (mine, team); the admin for Reviews (cycles, calibration, grade scale), Insights, People; the engineer for Targets (mine) because a manager has no targets of their own. Home was also measured as admin and as engineer.
- Height is `document.scrollingElement.scrollHeight`. Screens = height / viewport height, one decimal. A height of 800 at 1280 means the content is shorter than the viewport, so the page is exactly 1.0 screen. Heights include the staging banner (45 px) that exists only in staging; production is 45 px shorter. Layout width at 1280 is 1265 because of a 15 px classic scrollbar.
- First-screen test, at 1280: the heading, the summary (tiles, strip or attention list) and at least one full row or card of the main content are all inside the first 800 px. At 390: the same inside 844 px. "Main content starts at y" below is the top of the first list or table element.
- The first-sign-in tour dialog was dismissed before measuring (it covers the first screen of Home on a fresh account).
- Screenshots (full page, one per screen and width, named `area-screen-width.png`) are in `test-results/opt/` (gitignored). Persona suffixes: `-admin`, `-report`, `-manager`.

## 1. Screens, worst first

Sorted by height at 1280. Over-1.5-screens rows are in bold.

| # | Screen | Persona | Height / screens at 1280 | Height / screens at 390 | First screen at 1280 (summary, main content) | First screen at 390 |
|---|---|---|---|---|---|---|
| 1 | **Insights > People** | admin (90 rows) | **7,337 / 9.2** | **37,836 / 44.8** | No summary (none exists); table header at y=406, 5 rows visible. Partial | Table cards start y=454; first card visible. Partial |
| 2 | **People > People admin** | admin (page of 50 of 92 rows) | **4,919 / 6.1** | **15,064 / 17.8** | Summary yes (4 tiles); table header y=528, 1 to 2 rows of 83 to 116 px visible. Partial | Tiles only; list starts y=914. No |
| 3 | **Reviews > Calibration** | admin | **3,726 / 4.7** | **10,307 / 12.2** | Summary yes (3 tiles); grade distribution starts y=513; the people table starts about y=1,700. Summary only | Tiles, distribution at y=759; people table far below. Summary only |
| 4 | **People > Directory** | admin (page of 50 of 92 rows) | **2,655 / 3.3** | **8,204 / 9.7** | Yes: 4 tiles, table header y=528, 5 rows of 40 px visible | Tiles only; list starts y=854. No |
| 5 | **Home** | manager | **2,198 / 2.7** | **4,356 / 5.2** | Yes: attention list (3 rows) and the first row of 4 tiles; Goals and Targets start at y=900 | Header, attention rows (3 stacked cards); tiles below the fold. Partial |
| 6 | **Feedback > Results** | manager | **2,084 / 2.6** | **3,143 / 3.7** | Summary yes (3 tiles); ratings cards start y=494; the responses start about y=1,000. Summary and ratings | Tiles and one rating card. Partial |
| 7 | **Reviews > Grade scale** | admin | **1,928 / 2.4** | **3,705 / 4.4** | Yes: first row of 2 grade cards (each 480 px high) | First card only. Yes |
| 8 | **Home** | admin | **1,910 / 2.4** | **3,437 / 4.1** | Yes: attention empty-state card (86 px, y=283 to 369), then the 4 tiles (y=457 to 611) and Getting started; Goals and Targets start y=745 | Empty state, tiles start about y=640. Partial |
| 9 | **Home** | engineer | **1,613 / 2.0** | **3,088 / 3.7** | Yes: attention rows and tiles | Attention rows; tiles below. Partial |
| 10 | **Insights > Overview** | admin (manager identical: 1,525) | **1,525 / 1.9** | **2,506 / 3.0** | Yes: attention table (6 rows), 4 tiles, first chart cards | Attention table at y=375, tiles below. Partial |
| 11 | **Goals > Team** | manager | **1,378 / 1.7** | **3,111 / 3.7** | Summary yes; the empty "Waiting for your approval" block (heading and table card, y=592 to 936) pushes the team table to y=962, so no team row is visible. Summary only | Tiles only. No |
| 12 | **Goals > Alignment** | manager | **1,319 / 1.6** | **2,004 / 2.4** | Yes: tiles and 3 to 4 tree rows | Tiles; tree below. No |
| 13 | Targets > Team | manager | 1,234 / 1.54 | **3,672 / 4.4** | Summary yes; table starts y=689, 1 row visible. Partial | Tiles only. No |
| 14 | 1:1s > Meeting page | manager | 1,200 / 1.5 | 2,123 / 2.5 | Yes: both columns start at y=272 | Yes |
| 15 | Reviews > Team | manager | 1,095 / 1.4 | 2,412 / 2.9 | Summary yes; table starts y=600, 3 rows visible. Yes | Tiles only. No |
| 16 | People > Person | admin | 1,072 / 1.3 | 1,411 / 1.7 | Yes | Header card and details. Yes |
| 17 | Targets > Mine | engineer (1 target) | 942 / 1.2 | 1,251 / 1.5 | Yes | Tiles; target card below. Partial |
| 18 | Goals > Mine | manager | 928 / 1.2 | 1,662 / 2.0 | Tiles, weight bar and filters come first, so only the first table row fits (y=723). Partial | Tiles, then weight bar. No |
| 19 | Goals > Department, Company | manager | 834 / 1.0 | 1,516 / 1.8 | Yes: 2 rows | Tiles only. No |
| 20 | People > Departments | admin | 809 / 1.0 | 1,767 / 2.1 | Yes | Tiles; table below. Partial |
| 21 | Feedback > Requested | manager | 800 / 1.0 | 1,647 / 2.0 | Yes: 3 rows | Tiles only. No |
| 22 | Feedback > To give, About me | manager | 800 / 1.0 | 1,007 / 1.2 and 955 / 1.1 | Summary yes; 1 row visible. Partial | Tiles, then the row. Partial |
| 23 | Reviews > Cycles | admin | 800 / 1.0 | 1,023 / 1.2 | Yes | Yes |
| 24 | Reviews > Mine | manager | 800 / 1.0 | 955 / 1.1 | Yes (one card) | Yes |
| 25 | 1:1s > List | manager | 800 / 1.0 | 1,514 / 1.8 | Yes: 3 tiles and 4 rows | Tiles only. No |
| 26 | Goals > Drafts | manager | 800 / 1.0 | 967 / 1.1 | Yes: 3 rows | Yes |
| 27 | Targets > Mine | manager (no own targets) | 800 / 1.0 | 1,038 / 1.2 | Empty state under 4 tiles | Empty state under tiles |

Home is 2,198 px for the manager here (the brief said about 2,000; this includes the 45 px staging banner and the 56 px top bar). Twelve rows (ten distinct screens: Home is three rows) exceed 1.5 screens at 1280; Targets > Team is at 1.54 and the meeting page at exactly 1.5. At 390, 21 of 27 rows exceed 1.5 screens, and three exceed 10 (Insights > People 44.8, People admin 17.8, Calibration 12.2).

Verdicts for the 390 column and for admin rows are approximate: they come from the first list or table element's position plus the screenshots, not from a per-row probe. The first-row probe was run for the manager's screens at 1280.

Counts that drive the heights: Insights > People shows every person in one table (90 rows at 77 to 98 px, header 76 px). People admin and Directory are already paginated at 50 per page ("1-50 of 92"); admin rows are 83 to 116 px because each row stacks a state chip, a role chip, an invitation note and two buttons ("View as", "Actions"). Calibration lists all 37 people in the cycle at 58 to 94 px rows, even though 34 are not graded yet. Targets > Team rows are 58 to 78 px.

## 2. Spacing findings

Method: computed `padding`, `margin`, `gap`, `row-gap` and `border-radius` of every visible element in the page outlet, plus the measured distance between consecutive stacked blocks, on every screen at both widths. The CSS itself contains no raw pixel spacing (every value is a `--space-*` token or a calc of tokens), so the inconsistencies below are in which token is chosen for the same role, not in off-scale numbers.

Not findings (declared in `tokens.css` as control compensation, so they are by design): 3, 3.5, 5, 7, 7.5, 9 and 10 px paddings (`--size-*-padding-block`), the 1 px hairlines, and the 56 px tree indent (it is `--space-2 + 2 x --space-6`, a derived value).

| ID | Where | Measured | Should use |
|---|---|---|---|
| S1 | Gap between top-level blocks of a page. Home and Feedback > Results body: 32 px. Every tabbed screen (Goals, Targets, 1:1s, Feedback, Reviews, Insights, People): 24 px between blocks in the tab panel. | 32 vs 24 | One value. `--space-6` (24) between header and body only; `--space-4` (16) between sibling blocks and cards. Saves 8 px per gap, about 40 to 60 px on Home. |
| S2 | Card padding. Stat tiles, Home "Needs your attention" card and "Getting started": 16 px. Home section cards (goals, targets, 1:1s, review, feedback, team), Feedback results cards, meeting cards, review card, person card, grade scale cards: 20 px. Table cards: 0 px. | 16 vs 20 | One content-card padding, `--space-4`. List and table cards stay 0 with row padding. Saves 8 px height per card and 8 px width. |
| S3 | Gap inside a card. Stat tile 8 px; attention and Getting started cards 12 px; section cards 16 px. | 8 / 12 / 16 | Two steps only: `--space-2` (8) inside a text group, `--space-3` (12) between groups inside a card. |
| S4 | Two-column viz grid inside the Home goals card. | 20 px (the only 20 px gap in the app) | `--space-4` (16) |
| S5 | Grid gaps with different row and column values. Attention rows `8 / 12`; facts grids `12 / 16`; team facts `8 / 16`; meeting `8 / 12`; tree row `4 / 12`; plain card grids 16; legend and meter 8. | row not equal to column in 6 grids | One gap per grid (`--space-4` for card grids, `--space-3` for dense rows, `--space-2` for legends). |
| S6 | Dead space inside stat tiles. The "View ..." link sits at the tile bottom (its computed top margin is the leftover space), so equal-height tiles hold 20 to 80 px of blank space. Gap between the tile's text and its link: Goals 20, Feedback 20, Reviews 20, 1:1s 28, Targets team 60 and 44, Home engineer 48, phone 80. Tile content gap is 8. | 8 vs 20 to 80 | `--space-2` (8) always; the link sits straight under the text. Tile height 166 falls to about 130. |
| S7 | Stat tile height. Goals, Targets, Feedback, Reviews, People repeat the same 4-tile band under every tab. | 166 px high, 4 tiles, 6 screens x several tabs | See section 3: one 56 px summary strip. |
| S8 | Table row height against the row tokens (32 compact, 40 regular, 48 control). Directory 40; calibration grade table 32; Departments 48; Goals table 58; Cycles 75; Calibration people 58 to 94; Insights people 77 to 98; People admin 83 to 116. Insights people header 76 (wrapped labels) against 36 elsewhere. | 32 to 116 | `--size-row-regular` (40) for people and goal lists; `--size-row-compact` (32) for dense tables; keep line 2 in the side panel, not the row. |
| S9 | Same concept, two looks. "Needs your attention" on Home: rows 60 px with a kind chip and due date. "Needs attention" on Insights: rows 25 px, figure, link. | 60 vs 25 | One attention row component (rule 6). |
| S10 | Page chrome above the title. Staging banner 45 px, then a 56 px top bar holding only a help icon (admin pages also repeat a section name that differs from the H1: "Departments" over "People", "Calibration" over "Reviews"). The H1 starts at y=125 (y=132 on a phone). | 101 px | Remove the top bar (help moves to the sidebar footer) and put the page action beside the H1. Saves 56 px on every screen. |
| S11 | Page padding. Gutter 32 at 1280 (`--layout-gutter`), 16 at 390: matches the tokens. Block padding of the content wrapper is 24 top and 32 bottom at both widths (tokens are used, but the asymmetry is unexplained). | 24 / 32 | `--space-4` top and `--space-6` bottom at 390; `--space-6` both at 1280. |
| S12 | Ragged heights in Home card rows. The goals and targets pair is 482 and 170 px high; the one-on-ones, review and feedback trio is 318, 162 and 354. Cards align to the top, leaving blank holes. | holes of 312 x 465 and 192 x 304 px | Equal-height rows (grid `align-items: stretch` with content balanced), or put short cards in one column. |
| S13 | Empty blocks that take full height. Goals > Team "Waiting for your approval": heading plus a table card holding one message, 344 px (y=592 to 936). Home goals and targets: the "No targets" card is 170 px. | 170 to 344 | Collapse an empty section to a single 40 px line, or hide it. |
| S13b | Empty-state cards that squeeze their own text. In the Home one-on-ones, review and feedback row, an empty state puts its action button beside the text in a 304 px card; the text column shrinks to about 50 px and wraps one word per line (admin Home: "No one-on-ones booked" breaks into 6 lines, card 470 px high). | card 470 px, text 50 px wide | Stack the button under the text in narrow cards (`home-admin-1280.png`). |
| S13c | Chips overlap values in Targets > Team. The achievement figure ("102%", "92%", "125%") is cut by the status chip beside it, and two chips stack in a 58 to 78 px row (`targets-team-1280.png`). | text over chip | Give the achievement column a width for "999%" and keep one chip per row. |
| S14 | Type against the tokens. Tile figure measures 24/32 weight 500; `--text-figure` is 20/28 (the tile may use a larger step on purpose; the page title is 24/32 too). The page title is also 24/32, so the H1 and a KPI figure are the same size. | 24 vs 20 | Figure `--text-figure` (20/28); the H1 stays 24. |
| S15 | Radii. Cards 12 (`--radius-card`), controls 6, popovers 10, info boxes 8 (the grade-scale notice), dialogs 16, chips full. Nested check (inner radius = outer radius - padding, floored at 0): no violation found. The only inner radius that does not follow the rule is 2 px on stretched row links inside cards with padding of at least 12 (Home attention card, Reviews card, Targets card, person card): expected 0. | 2 vs 0 | `--radius-0` on stretched links, or keep 2 only for the focus ring. |
| S16 | Progress bars in the Alignment tree start at different x (1,009 and 997 px) because the status chip next to them has different widths ("At risk" and "On track"). | 12 px drift | Fixed-width chip column (rule 6). |
| S17 | Main navigation length. The admin sidebar lists Home, Goals, Targets, 1:1s, Feedback, Reviews, Insights, Calibration, People, Departments, Review cycles and Grade scale: 12 items, 4 of which are also tabs on Reviews and People. The manager's sidebar has 9 (it adds Tasks). Rule 13 allows at most 8. The sidebar list also scrolls inside itself at 800 px. | 12 and 9 vs 8 | Keep 8 items; Calibration, Review cycles, Grade scale, Departments live as tabs. |

## 3. Recommendations for the screens over 1.5 screens at 1280

These apply across screens, so they come first, with their saving.

- **G1 One summary strip instead of 4 tiles** (S7, S6): one 56 px row with at most 5 figures (rule 2), each with its comparison and its link (rule 7 and 11 stay true). The tiles are 166 px, so the saving is about 110 px, plus the 24 px gap. Used below.
- **G2 No top bar** (S10): saves 56 px everywhere.
- **G3 Filters beside the tabs**: Quarter and Status filters (62 px row on Goals) and the Department and Show selects (62 px on Insights, 50 px on Reviews) move into the tab row at the right: saves about 62 px.
- **G4 Empty sections collapse** (S13): saves 170 to 340 px where they occur.
- **G5 People rows are 40 px, details go to the side panel** (rule 16): row = avatar, name, designation, one status chip, a menu. Second lines (email, invitation text, grade rationale) open in the panel.
- **G6 Long lists page or scroll in place**: tables over 25 rows get 25 per page, or the table fills the viewport and scrolls inside with a sticky header.

Estimates are arithmetic on measured parts, not rendered results.

### 3.1 Insights > People, 7,337 px (admin, 90 rows)
Now: 10 columns squeezed into 943 px, so labels wrap (header 76 px) and every row is 77 to 98 px.
- Collapse 10 columns to 6: Person; Goals (count and "n at risk" in one cell); Last goal update; Target achievement; Last one-on-one; Review state. Feedback and "aligned" move to the person's side panel. Rows go to 40 px, header to 36 px. Page size 25: 36 + 25 x 40 + 48 (pagination) = 1,084, plus 130 of header, tabs and filters = about 1,215 (1.5). With the table scrolling inside the viewport instead: 1.0 screen (800) and all 90 rows reachable.
- Phone: each person becomes a 72 px two-line row (name and status chip; goals and last update) that opens the panel. 90 x 72 is 6,480, or with 20 per page about 1,700 (2.0). Today 37,836.

### 3.2 People > People admin, 4,919 px (50 rows)
Now: rows 83 to 116 px because the State cell stacks the state, the role and an invitation note, and the row actions sit in their own column.
- One chip for state, role and invitation in a single line; "View as" moves into the row menu with Actions; email and notes in the side panel. Row 40 px. The list is already 50 per page; at 25 per page: 36 + 1,000 + 48 = 1,084; with the 4 tiles turned into a 56 px strip (saves 134) and no top bar (56): about 1,200 (1.5). With in-place scrolling: 1.0.
- Phone: 72 px rows, 20 per page: about 1,700 (2.0) instead of 15,064.

### 3.3 Reviews > Calibration, 3,726 px
Now: 3 tiles (165), a distribution drawn twice (5 bars, about 190 px, then a 5-row table, about 190 px), a performance and potential grid (about 220 px), then 37 people at 58 px each (about 2,200).
- Merge the two distributions into one table with the bar inside the "Now" cell: saves about 190. Keep the 3 x 3 grid but show names as chips: about 170. Default the people table to "needs action" (graded or proposed: 3 rows) with a "34 not graded yet" row that expands, rows 40 px: 36 + 3 x 40 + 48 = about 200. Summary strip 56. Total: 54 (title) + 40 (tabs) + 56 + 190 + 170 + 200 + gaps 5 x 16 + padding = about 1,000 to 1,150 (1.3 to 1.4). With all 37 rows shown at 40 px: about 2,300 (2.9), instead of 3,726; use pagination or the in-place scroll for that view.
- Phone: 72 px rows: 37 x 72 = 2,664; default filter brings the page to about 2,000 (2.4), from 10,307.

### 3.4 People > Directory, 2,655 px (50 rows at 40 px)
Already a dense 40 px table. Remaining waste is the 4 tiles above it (166 + 24) and 50 rows at once.
- 56 px strip (saves 134); already 50 per page, so go to 25 per page or an in-place scroll table. 25 rows: 528 - 134 - 56 + 36 + 1,000 + 48 = about 1,420 (1.8). In-place scroll: 1.0. Row click opens the person in a side panel with a "Open full page" link (rule 16), so a person's page is not needed to scan the directory.
- Phone: 56 px rows, 20 per page: about 1,500 (1.8) instead of 8,204.

### 3.5 Home (manager), 2,198 px, target about 1.4 screens
Sections now: header and greeting 66; attention card 284; period tabs and 4 tiles 210; "Getting started" 86; goals and targets pair 482; one-on-ones, review, feedback trio 354; team card 408; gaps 32 and 24.
1. Header: drop the greeting line, the primary action stays beside the title: 66 to 38 (-28).
2. Remove top bar (-56).
3. Period tabs move into the summary strip as a small segmented control; 4 tiles (154) + tabs (40) + gap (16) become one 64 px strip (-146).
4. Two columns: attention list on the left (4 rows of 44 px under a 40 px head = 216) and "Coming up" on the right, one card with three 44 px rows (next one-on-one, review stage, feedback waiting), replacing the 354 px trio. The two columns replace 284 + 354 = 638 with about 230 (-408).
5. Getting started becomes a 48 px line of progress with "Show steps" (-38).
6. Goals and Targets side by side at equal height: goals as 3 rows of 40 px with the ring and status split on one 56 px line; targets as a list, or one 56 px empty line: about 232 instead of 482 (-250).
7. Team: the 6 facts join the card header as chips (they are already figures); the table shows 5 rows at 40 px: 56 + 36 + 200 = about 300 instead of 408 (-108).
8. Gaps 24 and 32 become 16 (about -50).
Total saving about 1,090 px, giving about 1,110 px (1.4 screens). The first screen would then show the summary strip, attention, coming up, and goals, which is 5 of the 7 cards allowed by rule 2.
- Admin Home (1,910): attention empty card 86 to a 48 px line (-38), summary strip (-146), Getting started to 48 (-38), goals and targets pair 441 to about 232 (-209), the three empty-state cards (470 px high) to three 48 px rows in one 150 px card (-320), set-up card 173 to 120 (-53), top bar and greeting (-84), gaps (-50): about 970 (1.2). Engineer Home (1,613) loses the same parts that apply: about 950 (1.2); both are estimates.
- Phone: summary strip as a horizontal scroll row (2 x 2 grid of 56 px mini tiles = 130), attention rows 56 px, goals and targets as a tab pair, team as 5 two-line rows: about 2,300 (2.7), from 4,356.

### 3.6 Feedback > Results, 2,084 px
Now: 3 tiles (122), ratings as 4 cards in 2 columns (464 with heading), then one 424 px card per reviewer (1,152).
- Tiles become a 48 px line ("4.4 average, 2 of 3 answered, 2 groups").
- Ratings become one table: a row per question, a column per group (Peers, Reports, Manager, Other, Overall) with a small bar in each cell: 40 + 4 x 40 = 200 (-264).
- Responses become an accordion list: 3 rows of 48 px (name, relationship, status, date), the first expanded (about 400). 3 x 48 + 350 = about 500 against 1,152 (-650); with 8 reviewers collapsed it stays about 430 + 350.
- Total about 102 + 16 + 48 + 16 + 200 + 16 + 500 + 56 = about 950 (1.2). Phone: about 1,900 (2.3), from 3,143.

### 3.7 Reviews > Grade scale, 1,928 px (admin)
Now: 5 grades as cards of 480 px (label, description, band, expected share, notice), two columns, three rows.
- One editable table: row = grade (label), description (2-line text field), band (select), expected share (number); about 72 px per row. 36 + 5 x 72 = 396, plus a 46 px notice and a 56 px save bar: about 500, plus title and tabs about 160 = about 660 (0.8). Share total (100%) as a live figure in the table footer.
- Phone: rows stack to 3 lines (about 150 each): 750 plus 400 = about 1,150 (1.4), from 3,705.

### 3.8 Insights > Overview, 1,525 px
Now: department bar 62, attention table 251, 4 tiles 126, then 2 x 2 chart cards of 276 and 440 px in which half of each card is empty (a 40 px sparkline and a 2-line text in a 276 px card).
- Department select moves into the tab row (-62). Tiles stay as the strip (126 to 64, -62). Chart cards become one row of 3 (goals by status, one-on-ones, feedback), 240 px high; reviews stages become a full-width 5-step strip of 96 px: 240 + 96 + 16 = 352 against 740 (-388).
- Total about 1,000 (1.25). Phone: about 1,900 (2.3), from 2,506.

### 3.9 Goals > Team, 1,378 px
Now: tiles 166, the "Show breakdown" line, Quarter and Status filters (62), a "Waiting for your approval" block that is empty (heading 28, note 20, a table card of 276 px that holds one message: 344 px in all), then the team table (6 rows at 58 px, owner names wrapping to two lines in a narrow column) starting at y=962.
- Strip replaces tiles and the breakdown line (-110 and -49); filters beside the tabs (-62); the approvals block appears only when something is waiting, as a 40 px notice (-344); rows 58 to 48 px with the owner in one line (6 rows: -60). About 1,378 - 625 = 750 (0.95). The first team row then starts at about y=300.
- Phone: strip, rows of 72 px: about 1,300 (1.5), from 3,111.

### 3.10 Goals > Alignment, 1,319 px
- Strip (-110), filters beside the tabs (-62), tree rows 58 to 40 px (12 rows x 18 = -216) with the status chip in a fixed column (S16): about 930 (1.2). Alignment is where the quarter filter matters least; keep the tree expanded by default and add a "collapse all" control.

### 3.11 Targets > Team, 1,234 px (1.54)
Now: tiles 166 (the first two tiles are 200 px high with the pace note wrapping), breakdown line, filters (62), table header 56, 7 rows at 58 to 78 px (513 in all).
- Strip (-110 and -49), filters beside tabs (-62), header 36 (-20), rows 48 px with one chip and the achievement figure in a fixed column (7 rows: about -170): about 820 (1.0).

### Also within reach at or under 1.5 screens
- Goals > Mine (928): strip (-110), weight bar into the strip as a 5th figure (-82), filters beside the tabs (-62): about 680 (0.85), so the first screen holds all 3 goals and room for 8 more.
- Feedback tabs, Reviews > Mine: the strip alone makes the first row visible at y about 300.

## 4. What looks dated

Observations from the screenshots, each tied to a file.

1. **Flat type scale.** Page title 24/32 medium, KPI figures 24/32 medium, section titles 18/28 medium, card titles 16/24 medium, everything else 14/20 regular (`home-home-1280.png`, `goals-mine-1280.png`). The title and the numbers compete; there is no large display figure and no tabular alignment in tiles. Weights are only 400 and 500, so hierarchy rests on size, which the tile figure erases (S14).
2. **A border and a shadow on every box.** Each card has a 1 px grey border plus `0 1px 3px` shadow, on a grey page, and cards nest: the Home "Your team" card holds a second bordered table card (`home-home-1280.png`, bottom); Needs attention is a card of rows each with its own divider. Modern dense dashboards use either flat bands separated by space, or one border, not both.
3. **Link soup.** The accent blue is both the primary button and every secondary action. A tile holds a figure and then a blue text link with a chevron ("View your goals >", "Show all 12", "See all >", "All goals >", "Open Insights >"); Home's content area holds 32 links and 6 buttons (`home-home-1280.png`). Chevron-link on every card is a 2015 pattern; a clickable figure or row removes them (rule 11 already says every figure opens its records).
4. **Over-generous density.** A tile that shows one number takes 166 px and 4 text lines (`goals-mine-1280.png`); a single goal row takes 58 px; People admin rows reach 116 px (`people-admin-1280.png`); stat tiles repeat under every tab. The text is 14 px on 20 px lines with 16 and 20 px card padding, so the content-to-whitespace ratio is low.
5. **Charts are thin and decorative.** Progress bars are 4 px; the stacked status bar is a 2 px-gapped two-color line; the "one-on-ones held each week" sparkline is a 40 px line with a label beside it and no values (`insights-admin-overview-1280.png`); the review ring packs "8% manager reviews in" into a 96 px donut at 12 px type. They match rule 8 (no gradients, no 3D) but carry little: no axis, no value labels, no comparison marks.
6. **Large empty cards.** Cards stretched to a row's height are half empty (`insights-admin-overview-1280.png`, feedback card; `home-home-1280.png`, targets card and review card). This is space spent on nothing.
7. **Empty chrome.** A 56 px bar holds only a help icon, above the page title, on every screen (`home-home-1280.png`).
8. **Sidebar repeats tabs.** The admin sidebar lists Calibration, People and Departments, which are also tabs of Reviews and People (`people-departments-1280.png`); the nav shows a "Take the tour" and "Collapse menu" pair in the footer on every page.
9. **Contradictory copy in tiles.** The feedback results tile shows "4.4 out of 5" with the note "No ratings yet" (`feedback-results-1280.png`). Not visual, but it reads as unfinished.
10. **Colour.** One blue and a neutral grey ramp; status pastels (amber, green, red) with a border on chips. There is no tinted surface, no second hue, and the blue is not used to show state, so the screens read flat and monotone.
11. **Phone: tables become labelled stacks.** Each row turns into a card of "label, value" pairs, 260 to 420 px tall (`insights-people-390.png`, truncated by the browser at 16,384 px; `calibration` and `people-admin` at 390). This is the largest source of phone height.
12. **Form cards of 480 px.** The grade scale card repeats "Name / Required", a three-line helper under "Performance band", and two stacked button rows, so five rows of fields take 1,500 px (`reviews-grade-scale-1280.png`). Form-in-a-card is the pattern to replace with a table of editable rows (section 3.7).

## Not measured or limited

- Goals, Feedback "Given" tab, Home "This month" and "This year" periods, drawers (side panels), dialogs, forms (new goal, schedule, new request) and the review assessment page were not measured; the brief listed the tabs and pages above.
- Persona coverage: Reviews > Mine and Team, Goals, Targets (team), 1:1s and Feedback were measured as the manager; Targets (mine) as the engineer; admin-only tabs as the admin. The admin sees a Reviews > Mine and Team that is empty because the admin is not in the cycle.
- The review cycle is in manager review. Calibration has proposals but no final grades; after calibration or publication the Reviews screens (My review, results) will differ.
- The seed has 92 people; real lists will be longer, so the list heights above grow linearly with rows.
- Heights include the 45 px staging banner. Text rendered with the bundled font; no throttling.
- The 390 screenshot of Insights > People is capped by the browser at 16,384 px of its 37,836 px.
- A 2 px blue box around the page title appears in screenshots of screens reached by scripted navigation. With a real click on a sidebar link it did not appear (the title is focused but not `:focus-visible`), so it is a measurement artifact and not reported as a finding; keyboard users will see a ring as wide as the title (832 px).
- Writes to encrypted fields (talking points, notes, targets' entries) returned errors until the local server was given a throwaway content key; this is a local setup issue, not measured behaviour.
