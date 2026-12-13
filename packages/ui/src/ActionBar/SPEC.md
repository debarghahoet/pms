# ActionBar

## 1. Why it exists
- Needed by: CMP-22 (12), extracted from FormShell's action bar (09 §11.3 #5 calls it sticky; it is fixed, §12). First consumers: FormShell on SCR-04; short forms without drafts (SCR-10, SCR-14, SCR-20) use it `static`.
- Not covered by: React Aria has no toolbar for form actions; a plain row of Buttons has no reserved status line, no fixed place, and no measured size for the notice bar.

## 2. Anatomy
- The box (`data-component="action-bar"`, `data-position`): fixed to the window and measured when `fixed-bottom` · the bar (`role="group"`, "Form actions"): the status line (`role="status"`, only when `status` is given) · a row: the actions (primary first), the hint, the far-end action.
- Built on: native `div`, `p`; Button (CMP-01) from the caller; the shared `useBlockSizeProperty` (`blockSize.ts`, also NoticeBar's; AppShell keeps its own copy).
- DOM order = reading order (09 §10.2, 2.4.3): status, primary, secondary actions, hint, far-end action. The fixed box stays last in its form's DOM.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| fixed box | position, inset | fixed; inset-inline 0, inset-block-end 0, at every width (AG-00's decision, §12) |
| fixed box | padding-inline | --layout-gutter: `<main>`'s, so the rows start where the page's do |
| fixed box | border-block-start, background, z-index | --size-border solid --color-border (a hairline where content scrolls under it); --color-bg-canvas; --z-sticky |
| fixed bar | max-inline-size, margin-inline | --layout-content-max, start-aligned (margin-inline-start 0, end auto): AppShell's content column, which starts the gutter after the pill |
| fixed status line and row | max-inline-size | --layout-measure: FormShell's, from the column's start |
| bar | padding-block, gap | --space-3; --space-2 between the status line and the row |
| bar | background | --color-bg-canvas |
| row | gap | --space-2 between rows, --space-4 between the groups; the actions --space-2 |
| status, hint | font, colour | --text-ui*, --color-text-muted (muted-canvas, 4.5:1 checked); status in tabular numerals |
| status | min-block-size | 1lh: the line is there when it is empty (LS-3) |

## 4. Variants and sizes
| Variant | When to use | Notes |
|---|---|---|
| fixed-bottom | every FormShell form | default; fixed to the window's bottom at every width; `<main>`'s end padding holds its place, so the form's end has no gap for it |
| static | short forms that fit the window, without FormShell (SCR-10) | in flow; no hairline; writes no offset |
- Buttons are md, 44 below 600 px (their own rule). Below 600 px the primary is full width (11 §11.9) and the others share the rows under it.

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | first paint | present with the page, never inserted | its rows | group "Form actions" |
| status changes | the caller's `status` | the words in the reserved line | unchanged: the line is 1lh, and each of UX-11's strings fits one line at 320 px | politely, by the status region |
| busy | the primary's `isPending` | the Button's own LS-8 swap | unchanged | the Button's pending label |
| disabled with a reason | paused, read-only | the Buttons' `disabledReasonId` | unchanged | the reason, as the Buttons' description |
| scrolling | the person | nothing: the bar stays on the window's bottom, and a notice sits on it | unchanged | — |

## 6. Accessibility
- A group named "Form actions" (12). The status line is a polite status region that exists before its words change (09 §10.4, 4.1.3).
- 2.4.11: the box writes its size, hairline included, to `--dock-offset`. NoticeBar's bottom edge is at that offset, and AppShell pads `<main>`'s end and the root's scroll padding by the notice bar plus the action bar. So the bar's buttons are never covered, the page's last field clears both at the end, and a focused field is never hidden under either.
- The hint is words, not a control; the shortcut works without it.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Status words | yes | LS-3: a reserved line | the line is 1lh, a row of its own, so no button moves |
| Notice bar arrives | yes | LS-4 | the bar is fixed and stays put; the notice rises in on top of it, its bottom edge at `--dock-offset`; `<main>` grows at its end only |
| Busy primary | no | LS-8 | Button keeps its label's box |
| Bar's size measured | no | in a layout effect, before the first paint | the offset and `<main>`'s end padding are right on the first frame |

## 8. Nesting
- Radius 0 and full width: the window's when fixed, with its rows at the form's measure; its form's when static. The buttons keep their own radius (12).

## 9. Motion
- None.

## 10. Copy
- Actions are 09 §9.2 verbs, from the caller. The hint is "Ctrl+Enter submits" (W-03). The status strings are UX-11's three.

## 11. Tests
- `ActionBar.test.ts`: a group "Form actions" in reading order, `fixed-bottom` by default; an empty status region before its words, kept as they change; no status line without autosave, and `static`; the fixed box's measured height, hairline included, on `--dock-offset`, removed on unmount; `static` observes nothing and writes 0.
- The bottom stack, in the same file, read from the stylesheets. Vitest doesn't load module CSS and happy-dom doesn't evaluate `calc()`, so the cascade itself isn't exercised; the arithmetic is.
  - One fixed rule and no other `position` in the file: fixed on both sides of 600 px.
  - The box's gutter is `<main>`'s, the bar's maximum and margins are AppShell's content column, and the rows' maximum is FormShell's measure.
  - With the sizes measured in AppShell (header 56, a one-line notice 45, the bar 89): the notice's bottom edge is the bar's top (89), and `<main>`'s end padding and the end scroll padding are 45 + 89 = 134.
- `AppShell.test.ts` (AG-10's): `<main>`'s end padding is the sum, and the root's scroll padding adds `--dock-offset`. `design/stylelint.test.ts`: the sum passes, one dock size alone fails, and `--dock-offset` is a known local property.
- In a real browser (the layout probe and journeys, with SCR-04): the bar on both sides of 600 px, the notice on it, a long form's end and a short one's.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- **Differs from 11 §11.7 rule 7 ("FormShell's sticky action bar") and 12 CMP-22 (`sticky` from 600 px): fixed at every width.** AG-00's decision (5 Dec 2026), for AG-01 to carry into 11 and 12. Built as rule 7, a sticky bar left the notice a bar-height up whenever it wasn't stuck, which is always on a form that fits its window, and at a long form's end the notice covered its buttons *(inferred: arithmetic)*. Fixed, the notice sits on the bar at every scroll position, and `<main>`'s end padding holds both places. The cost, accepted by AG-00: a short form keeps an empty bar-height at its end.
- The variant takes 12's name for the fixed bar, `fixed-bottom`; `position="sticky"` is gone (an API change; no caller used it).
- The box spans the window, as `<main>` does: the navigation is the top bar (11 §8.2), so nothing sits beside it. Its rows line up with a FormShell in AppShell's content column.
- Watch *(inferred)*: with a side panel (SidePanel, 1024 px and up) the form's column is the content column less 320 and a gutter. At 1024–1055 px that is under the 640 measure (608 at 1024), so the far-end action sits up to 32 px past the form's end edge. SidePanel's sticky height must also end above `--dock-size` plus `--dock-offset` (its own batch).
- Differs from 11 §11.9's sample: the status has a row of its own, not a side track. LS-3 allows "on its own line", W-03 draws it there, and at the 640 px measure SCR-04's three buttons leave a side track about 170 px wide.
- Differs from 12's tokens: no `--shadow-1`. DESIGN.md gives it to the action bar "when content scrolls under", which needs a scroll listener; the hairline does the work, as on AppShell's header.
- For callers: one fixed bar per page (it owns `--dock-offset`).
