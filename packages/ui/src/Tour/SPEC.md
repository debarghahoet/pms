# Tour

## 1. Why it exists
- Needed by: the guided tours (apps/pms-web/spa/shared/tour), offered on a first sign-in and from the person menu (docs/design/dashboard-ux-analysis.md, rules 31 and 33).
- Screens: any signed-in screen.
- Not covered by: Popover is anchored to a trigger and closes on an outside press; Dialog is modal. A tour points at a control the person has not touched and leaves the page usable.

## 2. Anatomy
- Parts: the root (`data-component="tour"`, `data-state` waiting, moving or shown, in a portal at the end of `<body>`), the dim (the whole screen in the scrim colour, less up to two cut-outs, by `clip-path`; takes no press) and two cut-out slots (each a box at a target with its cover, which fills it when closed, and its ring), the card (`role="dialog"`, `aria-modal="false"`): "Step n of m", title, one or two sentences, Skip tour, Back, Next or Done.
- Files: `Tour.tsx` draws the spotlight and places the card; `useTour.ts` is the engine (waiting for a step's element, scrolling, following, placing, announcing, focus, Escape); `TourCard.tsx` is the card, which holds no state; `geometry.ts` is `placeTourCard` and `findTourTarget`, plain code; `tourTypes.ts` the types, the words and the timings.
- Built on: the kit's Button; LiveAnnouncer for the announcements; no React Aria overlay, because nothing here may trap focus or make the page inert.
- DOM order = reading order: the card follows the page. Focus goes to the card when a step first shows.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| cut-out slot | position | the target's box, set as `--tour-x`, `--tour-y`, `--tour-width`, `--tour-height` on the slot by the component; `--space-1` around it. The box is pinned at the screen's top left (`top: 0; left: 0`), sized by its right and bottom insets and moved by `translate` |
| card | position | `--tour-card-x`, `--tour-card-y` by `translate` from `top: 0; left: 0`; as a sheet, `top: 100%` and `translate: 0 -100%` |
| spotlight | border-radius | --radius-popover (10) = the control's 6 + `--space-1` 4 |
| dim | background-color, clip-path | --color-scrim; the cut-outs are holes in a `path()` (their room 4 = --space-1, their corner 12 = --radius-popover; a test reads both from tokens.css). The cover is --color-scrim, the ring --size-focus-ring solid --color-accent |
| card | background-color, color, border | --color-bg-canvas, --color-text, --size-border solid --color-border |
| card | border-radius, padding | --radius-card (12), --space-4 (16 is wider than the corner, so the buttons keep their own radius) |
| card | width | min(100% − 2 × --space-4, 7 × --space-12 = 336) |
| card, spotlight | z-index | --z-popover |
| dim | motion | fades in over --motion-slow as the tour begins (motion.css's fade); out with everything else over --motion-base, exit easing |
| cut-out | motion | opens (cover away, ring in) over --motion-base with --motion-ease; closes over --motion-fast with --motion-ease-exit; opacity only |
| card | motion | rises 8 into place as it fades in over --motion-base (motion.css's rise); fades out over --motion-fast, exit easing; glides by `translate` over --motion-slow with --motion-ease |
| words | motion | the old fade out and the new fade in, each --motion-fast, one after the other |

## 4. Variants and sizes
| Variant | When | Notes |
|---|---|---|
| beside the target | 600 px and wider | below, above, to the right or to the left, whichever has room, kept inside the screen's margins (`placeTourCard`) |
| bottom sheet | under 600 px | full width at the bottom edge, rounded at the top; the target is scrolled clear of it |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| waiting | before the first step has settled | drawn but invisible; the card is inert and hidden from assistive technology | the card's | nothing |
| glide | Back or Next, the next target on the same page, in view and still | nothing closes: the card moves to its new place by `translate` (--motion-slow) as the two cut-outs cross-fade (the new one opens, the old one closes, the dim unchanged) and the words change inside it; a press while it moves takes the long way | unchanged | "Step n of m. Title. Body", polite |
| moving | Back or Next to a target that needs a scroll or another page, or the owner moves the index | at once: both covers close the cut-outs (the dim stays whole), the card fades out; it stays in the page and keeps focus, its Back and Next do nothing, Skip tour works. Its words change only once it has gone | unchanged | nothing |
| step | its element is found and has kept one box for 3 frames (1000 ms at most), scrolled into view if it must be | a cut-out opens at the target and the card rises in beside it (the first step waits for the dim to have faded in) | the card's: fixed width, height of its words | "Step n of m. Title. Body", polite |
| skipped | no element within `waitMs` (2000) | the next step in the direction of travel | n/a | nothing |
| lost | the element the step opened on goes while it shows | moving, and waits for it as for a new step, then skips | n/a | nothing |
| closing | Done, Skip tour, Escape, or no step could be shown | everything fades out together (--motion-base, exit easing) and the owner is told when it has; a second press changes nothing | none | nothing |
| closed | after closing | the portal is removed, focus returns to where it was as the first card took it | none | nothing |

## 6. Accessibility
- Role and name: dialog, "Guided tour"; non-modal, so the page stays reachable and nothing is made inert.
- Keyboard: Escape ends the tour from anywhere unless something else took the key; the buttons are in reading order, Skip tour first.
- Focus: to the card when a step first shows; kept on a pressed button between steps; returned at the end.
- Target size: the kit's Button (44 px below 600 px). Contrast: muted text on canvas, 4.5:1.

## 7. Layout-shift plan
| Change | Async? | Technique | Why nothing moves |
|---|---|---|---|
| The card, the spotlight | yes | fixed position in a portal | neither takes space in the page |
| Following a target, going to the next step | yes | both are moved by `translate` from a corner that never moves; the spotlight is sized by its right and bottom insets | a layout box that does not move is not a layout shift; a test reads the CSS for it, and the tour recording shows no shift entry from the tour |
| A sheet with more words | yes | pinned at `top: 100%` and lifted by `translate: 0 -100%` | it grows upward without its box moving |
| A step's content | no | the card is a fixed width, and every step's words share one grid cell (the others hidden by visibility, keeping their box, 11 §11.12), so the card is as tall as its tallest step; Next and Done share one cell the same way; Back keeps the right edge for Next | the card never changes size between steps, so Skip, Back and Next never move, even while it is faded out (the browser counts a shift at opacity 0 too) |
| The spotlight's box | yes | whole pixels, edges rounded | the closed cover meets the dim edge to edge, with no half-covered seam |
| A page change during a tour | yes | no cross-fade while a tour is on screen (routing/pageTransition.tsx) | a view transition draws the page above everything, the dim included |
| The page under a step that is arriving | yes | the step shows only once its target has kept one box for 3 frames, and the spotlight follows the element it opened on, never another match of the selectors | it opens once, where the target rests: no stale spotlight on the old page and no second jump |

## 8. Nesting
- Hosts rounded children? Buttons only, inside padding (16) wider than the card's corner (12): they keep `--radius-control`.
- Is nested? no.

## 9. Motion
- Opacity and transform only, with the --motion-* tokens, as ui-standards' Guided tour row and Motion section say. The start: the dim fades in (--motion-slow), then a cut-out fades in on the first target and the card rises 8 into place (--motion-base). Back or Next on one page, to a target in view and still (the same box for 3 frames within 150 ms): the card glides (`translate`, --motion-slow, --motion-ease), the cut-outs cross-fade (opacity) and the words change inside the card (--motion-fast). A target that needs a scroll or another page: the cut-outs close (the dim stays whole) and the card fades out at once, the page scrolls smoothly, and both return once the target has stopped moving. Finishing or skipping fades everything out together (--motion-base, exit easing).
- Two cut-outs exist so that the dim is one surface that never changes while one target gives way to the next: a single cut-out cannot hold two holes, and two overlapping dims would darken where they meet. Each cut-out keeps its place while it closes and takes the next target only when it is closed.
- Placement (`translate`) is transitioned only during a glide, so following a scrolling target keeps pace with it.
- tokens.css sets every duration to 0 ms under reduced motion: every one of these is a cut, and the smooth scroll to a target becomes an instant one.
