# Tour

## 1. Why it exists
- Needed by: the guided tours (apps/pms-web/spa/shared/tour), offered on a first sign-in and from the person menu (docs/design/dashboard-ux-analysis.md, rules 31 and 33).
- Screens: any signed-in screen.
- Not covered by: Popover is anchored to a trigger and closes on an outside press; Dialog is modal. A tour points at a control the person has not touched and leaves the page usable.

## 2. Anatomy
- Parts: the root (`data-component="tour"`, in a portal at the end of `<body>`), the spotlight (a cut-out with a wide shadow that dims the rest of the page; takes no press), the card (`role="dialog"`, `aria-modal="false"`): "Step n of m", title, one or two sentences, Skip tour, Back, Next or Done.
- Files: `Tour.tsx` draws the spotlight and places the card; `useTour.ts` is the engine (waiting for a step's element, scrolling, following, placing, announcing, focus, Escape); `TourCard.tsx` is the card, which holds no state; `geometry.ts` is `placeTourCard` and `findTourTarget`, plain code; `tourTypes.ts` the types, the words and the timings.
- Built on: the kit's Button; LiveAnnouncer for the announcements; no React Aria overlay, because nothing here may trap focus or make the page inert.
- DOM order = reading order: the card follows the page. Focus goes to the card when a step first shows.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| spotlight | position | the target's box, set as `--tour-top`, `--tour-left`, `--tour-right`, `--tour-bottom` by the component; `--space-1` around it |
| spotlight | border-radius | --radius-popover (10) = the control's 6 + `--space-1` 4 |
| spotlight | box-shadow, outline | `0 0 0 100vmax var(--color-scrim)`, --size-focus-ring solid --color-accent |
| card | background-color, color, border | --color-bg-canvas, --color-text, --size-border solid --color-border |
| card | border-radius, padding | --radius-card (12), --space-4 (16 is wider than the corner, so the buttons keep their own radius) |
| card | width | min(100% − 2 × --space-4, 7 × --space-12 = 336) |
| card, spotlight | z-index | --z-popover |
| card | motion | `data-motion="rise"` (card) and `"fade"` (spotlight): motion.css, --motion-slow, opacity and transform only |

## 4. Variants and sizes
| Variant | When | Notes |
|---|---|---|
| beside the target | 600 px and wider | below, above, to the right or to the left, whichever has room, kept inside the screen's margins (`placeTourCard`) |
| bottom sheet | under 600 px | full width at the bottom edge, rounded at the top; the target is scrolled clear of it |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| waiting | a step's element is not on screen yet | the previous card stays; nothing else | unchanged | nothing |
| step | its element is found | the spotlight and the card move to it | the card's: fixed width, height of its words | "Step n of m. Title. Body", polite |
| skipped | no element within `waitMs` (2000) | the next step in the direction of travel | n/a | nothing |
| lost | the element goes while its step shows | waits for it as for a new step, then skips | n/a | nothing |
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
| A step's content | no | the card is a fixed width; Back keeps the right edge for Next | the buttons do not move |

## 8. Nesting
- Hosts rounded children? Buttons only, inside padding (16) wider than the card's corner (12): they keep `--radius-control`.
- Is nested? no.

## 9. Motion
- Opacity and transform only, through motion.css and the --motion-* tokens; the spotlight and the card change place without a transition (inset is not animated). tokens.css sets every duration to 0 ms under reduced motion, and the smooth scroll to a target becomes an instant one.
