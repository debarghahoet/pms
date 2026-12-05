# ActionBar

## 1. Why it exists
- Needed by: CMP-22 (12), extracted from FormShell's sticky action bar (09 §11.3 #5). First consumers: FormShell on SCR-04; short forms without drafts (SCR-10, SCR-14, SCR-20) use it `static`.
- Not covered by: React Aria has no toolbar for form actions; a plain row of Buttons has no reserved status line, no sticky place, and no measured size for the notice bar.

## 2. Anatomy
- The outer box (`data-component="action-bar"`, `data-position`) · the bar (`role="group"`, "Form actions"): the status line (`role="status"`, only when `status` is given) · a row: the actions (primary first), the hint, the far-end action.
- Built on: native `div`, `p`; Button (CMP-01) from the caller; the shared `useBlockSizeProperty` (`blockSize.ts`, also NoticeBar's; AppShell keeps its own copy).
- DOM order = reading order (09 §10.2, 2.4.3): status, primary, secondary actions, hint, far-end action.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| bar | padding-block, gap | --space-3; --space-2 between the status line and the row |
| bar | background | --color-bg-canvas |
| sticky bar | border-block-start | --size-border solid --color-border (a hairline where content scrolls under it) |
| sticky outer box | inset-block-end, z-index | 0: on the window's bottom edge, with a notice directly above it (11 §11.7 rule 7); --z-sticky |
| row | gap | --space-2 between rows, --space-4 between the groups; the actions --space-2 |
| status, hint | font, colour | --text-ui*, --color-text-muted (muted-canvas, 4.5:1 checked); status in tabular numerals |
| status | min-block-size | 1lh: the line is there when it is empty (LS-3) |
| below 600 px, sticky | the bar | fixed: inset-inline 0, inset-block-end 0, --z-sticky, padding-inline --layout-gutter |
| below 600 px, sticky | the outer box | padding-block-start var(--dock-offset, 0px): keeps the bar's place at the form's end |

## 4. Variants and sizes
| Variant | When to use | Notes |
|---|---|---|
| sticky | forms that run past the window: FormShell | default; below 600 px fixed to the window's bottom (M-02, 12's `fixed-bottom`) |
| static | short forms that fit the window (SCR-10) | in flow; no hairline; writes no offset |
- Buttons are md, 44 below 600 px (their own rule). Below 600 px the primary is full width (11 §11.9) and the others share the rows under it.

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | first paint | present with the page, never inserted | its rows | group "Form actions" |
| status changes | the caller's `status` | the words in the reserved line | unchanged: the line is 1lh, and each of UX-11's strings fits one line at 320 px | politely, by the status region |
| busy | the primary's `isPending` | the Button's own LS-8 swap | unchanged | the Button's pending label |
| disabled with a reason | paused, read-only | the Buttons' `disabledReasonId` | unchanged | the reason, as the Buttons' description |
| stuck | scrolling | the sticky bar rests on the window's bottom edge; a notice sits directly above it | unchanged | — |

## 6. Accessibility
- A group named "Form actions" (12). The status line is a polite status region that exists before its words change (09 §10.4, 4.1.3).
- 2.4.11: the bar writes its size to `--dock-offset`. NoticeBar rises by it, and AppShell's root scroll padding is the notice bar plus this, so a focused field is never hidden under either. Below 600 px the outer box keeps the bar's place, so the form's last field scrolls clear. From 600 px up, wherever the bar isn't stuck is an open finding (§12).
- The hint is words, not a control; the shortcut works without it.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Status words | yes | LS-3: a reserved line | the line is 1lh, a row of its own, so no button moves |
| Notice bar arrives | yes | LS-4 | the bar stays put: the notice rises in above it, lifted by `--dock-offset` (11 §11.7 rule 7) |
| Busy primary | no | LS-8 | Button keeps its label's box |
| Bar's size measured | no | in a layout effect, before the first paint | the offset is right on the first frame |

## 8. Nesting
- Radius 0, the full width of its form; the buttons keep their own radius (12).

## 9. Motion
- None.

## 10. Copy
- Actions are 09 §9.2 verbs, from the caller. The hint is "Ctrl+Enter submits" (W-03). The status strings are UX-11's three.

## 11. Tests
- `ActionBar.test.ts`: a group "Form actions" in reading order, sticky by default; an empty status region before its words, kept as they change; no status line without autosave, and `static`; the sticky bar's measured height on `--dock-offset`, removed on unmount; `static` observes nothing and writes 0.
- `AppShell.test.ts`: the root's scroll padding adds `--dock-offset`. `design/stylelint.test.ts`: `--dock-offset` is a known local property.
- The CSS source, read in the test: the sticky box rests at `inset-block-end: 0`, and below 600 px it is static, with no inset of its own.
- The geometry (sticky, fixed below 600 px, the bottom stack, a long form's end) needs a real browser: the layout probe and journeys, with SCR-04.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Built to 11 §11.7 rule 7 at every width (§11.17: "the same rules hold at every width"): the notice bar rises by `--dock-offset`, and the sticky bar never moves for it.
- Open finding against rule 7, from 600 px up *(inferred: arithmetic, not run in a browser)*. FormShell's bar is always sticky and always writes `--dock-offset`, so a notice always sits one bar-height (12 + 20 + 8 + 36 + 12 + 1 = 89 px) above the window's edge. While the bar is stuck, that is rule 7's stack. Whenever it isn't, the notice floats 89 px up, with the page showing in the strip under it:
  - a form that fits its window: always;
  - a long form's end: the bar rests in flow on the shell's 32 px content padding plus `--dock-size`, so the notice covers its lowest min(notice, 89 − 32) px. Any notice is at least 45 px, so that is the buttons row, and on the way down to its stuck place the bar passes under the notice. Paused and read-only disable those buttons, and network defeats them, but a focused button would be hidden (2.4.11).
  - Below 600 px the bar is fixed and its outer box keeps its place, so neither happens.
  - Ways out, for the build lead. The bar fixed at every width, as below 600 px, closes both; it then spans the window, not the form's column, and a short form keeps an empty bar-height at its end. `<main>`'s end padding adding `--dock-offset` (AppShell, AG-10's) only clears a long form's resting end; the notice still floats.
- Differs from 11 §11.9's sample: the status has a row of its own, not a side track. LS-3 allows "on its own line", W-03 draws it there, and at the 640 px measure SCR-04's three buttons leave a side track about 170 px wide.
- Differs from 12's tokens: no `--shadow-1`. DESIGN.md gives it to the sticky bar "when content scrolls under", which needs a scroll listener; the hairline does the work, as on AppShell's header.
- For callers: one sticky bar per page (it owns `--dock-offset`).
