# Tour

## 1. Why it exists
- Needed by: the guided tours (apps/pms-web/spa/shared/tour), offered on a first sign-in and from the person menu (docs/design/dashboard-ux-analysis.md, rules 31 and 33).
- Screens: any signed-in screen.
- Not covered by: Popover is anchored to a trigger and closes on an outside press; Dialog is modal. A tour points at a control the person has not touched and leaves the page usable.

## 2. Anatomy
- Parts: the root (`data-component="tour"`, `data-state` waiting, moving or shown, in a portal at the end of `<body>`), the spotlight (a cut-out with a wide shadow that dims the rest of the page; takes no press) with its cover (fills the cut-out between steps) and its ring, the card (`role="dialog"`, `aria-modal="false"`): "Step n of m", title, one or two sentences, Skip tour, Back, Next or Done.
- Files: `Tour.tsx` draws the spotlight and places the card; `useTour.ts` is the engine (waiting for a step's element, scrolling, following, placing, announcing, focus, Escape); `TourCard.tsx` is the card, which holds no state; `geometry.ts` is `placeTourCard` and `findTourTarget`, plain code; `tourTypes.ts` the types, the words and the timings.
- Built on: the kit's Button; LiveAnnouncer for the announcements; no React Aria overlay, because nothing here may trap focus or make the page inert.
- DOM order = reading order: the card follows the page. Focus goes to the card when a step first shows.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| spotlight | position | the target's box, set as `--tour-x`, `--tour-y`, `--tour-width`, `--tour-height` by the component; `--space-1` around it. The box is pinned at the screen's top left (`top: 0; left: 0`), sized by its right and bottom insets and moved by `translate` |
| card | position | `--tour-card-x`, `--tour-card-y` by `translate` from `top: 0; left: 0`; as a sheet, `top: 100%` and `translate: 0 -100%` |
| spotlight | border-radius | --radius-popover (10) = the control's 6 + `--space-1` 4 |
| spotlight | box-shadow | `0 0 0 100vmax var(--color-scrim)`; the cover is --color-scrim, the ring --size-focus-ring solid --color-accent |
| card | background-color, color, border | --color-bg-canvas, --color-text, --size-border solid --color-border |
| card | border-radius, padding | --radius-card (12), --space-4 (16 is wider than the corner, so the buttons keep their own radius) |
| card | width | min(100% − 2 × --space-4, 7 × --space-12 = 336) |
| card, spotlight | z-index | --z-popover |
| card, spotlight | motion | motion.css's swap: `data-motion="swap-rise"` (card) and `"swap"` (spotlight, cover, ring); out in --motion-fast with --motion-ease-exit, in with --motion-slow and --motion-ease; opacity and transform only |

## 4. Variants and sizes
| Variant | When | Notes |
|---|---|---|
| beside the target | 600 px and wider | below, above, to the right or to the left, whichever has room, kept inside the screen's margins (`placeTourCard`) |
| bottom sheet | under 600 px | full width at the bottom edge, rounded at the top; the target is scrolled clear of it |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| waiting | before the first step has settled | drawn but invisible; the card is inert and hidden from assistive technology | the card's | nothing |
| moving | Back or Next pressed, or the owner moves the index | at once: the cover fills the cut-out (the dim stays whole), the ring fades, the card fades out and drops 8 px; it stays in the page and keeps focus, its Back and Next do nothing, Skip tour works. Its words change only once it has gone | unchanged | nothing |
| step | its element is found and has kept one box for 3 frames (1000 ms at most), scrolled into view if it must be | the spotlight jumps there under its cover, then the cut-out opens and the card rises in beside it | the card's: fixed width, height of its words | "Step n of m. Title. Body", polite |
| skipped | no element within `waitMs` (2000) | the next step in the direction of travel | n/a | nothing |
| lost | the element the step opened on goes while it shows | moving, and waits for it as for a new step, then skips | n/a | nothing |
| closed | Done, Skip tour, Escape, or no step could be shown | the portal is removed, focus returns to where it was as the first card took it | none | nothing |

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
- Opacity and transform only, through motion.css's swap and the --motion-* tokens. Between steps: out at once (--motion-fast, exit ease), the change made while out, then in (--motion-slow): the spotlight never slides across a changing page and the card never shows the next step's words before it has gone.
- Placement (`translate`) is never animated, so following a scrolling target keeps pace with it.
- tokens.css sets every duration to 0 ms under reduced motion, the card's 8 px drop goes, and the smooth scroll to a target becomes an instant one.
