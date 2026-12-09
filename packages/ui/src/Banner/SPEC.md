# Banner

## 1. Why it exists
- Needed by: CMP-37 (12; 09 §11.3 #4). First consumers: AppShell and SCR-01: the staging banner on every staging screen (08 §A4.1a), and the bottom notice bar (08 §A4.9, D97).
- Screens: SCR-01; every signed-in screen (shell set).
- Not covered by: nothing in React Aria; 11 §11.7 sets the two placements, the order and the measuring.

## 2. Anatomy
- `Banner` (under the header): the words (`p`) · optional action · "Dismiss" (a quiet Button) for the kinds 09 marks dismissible.
- `BannerStack`: the column under the header that orders and limits Banners.
- `Notice` (the bottom bar): the error shape for paused and network · the words · optional action ("Copy text", "Try again").
- `NoticeBar`: a fixed dock at the bottom holding two live regions (`role="alert"`, `role="status"`), always present, and at most one Notice in one of them.
- Built on: `<div>`, `<p>`, Button (CMP-01), Icon (`error`). `data-*` props (string, number or boolean) go to the root of Banner and Notice.
- The containers' contract: BannerStack and NoticeBar read their children's kinds, so each child must be a Banner (or Notice) element itself, or a Fragment or array of them; `null` and `false` are skipped. A wrapper component can't be read before it renders, so it throws, as React Router does for a stray child of `<Routes>`, rather than being dropped silently: banners are decided at route render, so the route's first render shows the mistake (tested). Put a conditional banner in place: `{staging ? <Banner kind="environment" …>…</Banner> : null}`.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| banner, notice | padding | --space-3 block × --space-4 inline (DESIGN.md: 12 · 16) |
| banner, notice | gap | --space-2, words to action (DESIGN.md ladder: 8 < 12) |
| info (every banner under the header, read-only) | background, text, hairline | --color-info-bg, --color-info-text, --color-info-border |
| warning (paused, network) | background, text, hairline | --color-warning-bg, --color-warning-text, --color-warning-border |
| banner | border-block-end | --size-border (a hairline under each) |
| notice | border-block-start | --size-border (its edge faces the page) |
| words | font | --text-ui* (14/20) |
| error shape | size, gap | 20 beside 14/20 text; --space-1-5 to the words (11 §13.4) |
| dock | inset-block-end | var(--dock-offset, 0px): directly above a form's action bar, at every width (11 §11.7 rule 7, §11.17) |
| dock | z-index | --z-banner (20) |
| notice entering | opacity, transform | --motion-base, --motion-ease: from 0 and translateY(100%) (11 §11.7) |
| radius | — | none: full width (--radius-0) |

## 4. Variants and sizes
| Kind | Placement | Tone, icon | Dismiss | Live role | Cites |
|---|---|---|---|---|---|
| environment | under the header, first, not counted | info, none *(proposal)* | never | none | 08 §A4.1a |
| acting-for | under the header | info, none | no | none | 09 §3.8 |
| on-notice | under the header | info, none | no | none | 09 §3.8 |
| hot-fix | under the header | info, none | yes | none | 09 §3.8 |
| guide-updated | under the header | info, none | yes | none | 09 §3.8 |
| back-after-pause | under the header | info, none | yes | none | 09 §3.8 |
| planned-maintenance | under the header | info, none | yes | none | 09 §3.8 |
| paused | the bottom bar | warning, error | — | alert | 09 §3.8, §10.4; 11 §2.5, §9.1 |
| read-only | the bottom bar | info, none *(proposal)* | — | status | 11 §11.7 |
| network | the bottom bar | warning, error *(proposal: an error message, 09 §9.5)* | — | status | 11 §11.7 |

Under the header the order is 09 §3.8's: acting for, then the others in its table's order. In the bar: paused, then read-only, then network (11 §11.7 rule 5). Its controls are md.

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| under the header | route render | in the first paint, with the page | its words' height | read in page order (no live role) |
| stacked | more than two apply | the stack shows environment, then the first two; a third waits | unchanged | — |
| dismissed | Dismiss | focus moves to the page's `h1`, then the caller removes it; a waiting third takes its place | the person's input, in the click's frame (LS-6) | — |
| notice arrives | the caller passes a Notice | it rises in at the bottom; `--dock-size` grows | an overlay; the page gains end padding (LS-4) | once: paused as an alert, the others as status |
| notice changes kind | a more urgent one, or another | a new element, keyed by kind (rule 4) | the overlay's own | once |
| notice leaves | the condition ends | removed; `--dock-size` back to 0 | nothing above moves | — |
| long text | — | wraps; the actions go under the words | grows in block size | — |

## 6. Accessibility
- Banners under the header have no live role: they're in the first paint and read in page order (12). They never take focus.
- The bar's two live regions exist before any notice, so a notice inserted into one is announced: paused as an alert (09 §10.4), read-only and network as status (12). Tested.
- Under a modal Dialog the bar stays audible: it is marked `data-react-aria-top-layer`, React Aria's mark for toasts, so the modal doesn't make it inert. A paused notice that answers an action taken in a confirm dialog is still heard (tested, both when it was there first and when it arrives). The scrim still covers it, and focus stays in the dialog.
- Dismiss is a text Button named "Dismiss" and described by the banner's words, so several are told apart. After it, focus goes to the page's `h1` (11 §15.2), given `tabindex="-1"` if it has none. Tested.
- Colour isn't the only signal: the words carry the meaning; paused and network add the error shape.
- 2.4.11: AppShell pads `<main>` and the root's scroll padding by `--dock-size` plus `--dock-offset`, so neither the page's end nor a focused field is ever hidden behind the bar or a form's action bar. On a form the bar sits directly on the action bar, which is fixed to the window's bottom at every width (AG-00's decision): its bottom edge is at `--dock-offset` (11 §11.7 rule 7, §11.17), so it never floats and never covers the bar.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Banners under the header | no | LS-5: in the first paint | Decided from the URL and session at route render; they don't change until a dismiss or a navigation |
| Dismiss | no | LS-6: the person's input | Removed in the click's frame |
| Notice arrives or leaves | yes | LS-4: a fixed overlay plus end padding | The bar overlays the page; the padding grows or shrinks at the document's end, below everything (11 §11.7, tested there) |
| Notice changes | yes | rule 4: keyed by kind | A new element, not one that grows |

## 8. Nesting
- Full width, radius 0. Buttons and Links inside keep their own radii.

## 9. Motion
- The notice rises in: opacity and translateY(100%) to 0 at --motion-base (`@starting-style`). It leaves at once. Reduced motion sets the duration to 0. Banners under the header don't animate: they come with the page.

## 10. Copy
- Every word comes from the caller (09 §3.8, §9.5), with dates and times per 09 §9.4. The kit's only word is "Dismiss". The staging banner's words come from the staging-only build (08 §A4.1a); they never appear in the kit, so production's build carries neither them nor the attribute that marks them (08 §A4.1a test 4c).

## 11. Tests
- Files: `Banner.tsx` is `Banner` and `BannerStack` (under the header); `Notice.tsx` is `Notice` and `NoticeBar` (the bottom bar); `pick.ts` is how both read their children. The tests below are in `Banner.test.ts`.
- `Banner.test.ts`: a Fragment's banners are read, and a wrapper or bare text throws; a boolean `data-*` value reaches the root; the bar stays audible under a modal Dialog; words, action and Dismiss in order, info tone, no icon, no live role, and `data-*` on the root; the stack puts environment first, uncounted, then two in 09's order, and a dismiss lets the third in; nothing renders with no banners; Dismiss is described by the words and moves focus to the `h1`; type errors for dismissing environment and for a dismissible kind without `onDismiss`; the bar's two live regions exist before a notice; paused wins over network and is the alert, warning-toned with the error shape; a change of kind replaces the element, read-only and network in the status region; `--dock-size` is 0 while empty, follows the measured height, and is removed on unmount; the CSS source lifts the dock by `--dock-offset` in its one rule, at every width.
- Journeys, probe, axe and screenshots: open, with AppShell and SCR-01.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 12: its anatomy says "Icon (info or △)"; 11 §9.1 says information banners lead with their words and have no icon, and the paused banner takes the error shape. Built to 11.
- Proposals: `environment`'s info tone; read-only's info tone; network's warning tone and error shape; a third banner waits until one is dismissed (12's own proposal).
- AppShell's part (AG-10): render `BannerStack` under the header and `NoticeBar` once; set `<main>`'s end padding and the root's end scroll padding to `calc(var(--dock-size, 0px) + var(--dock-offset, 0px))` (11 §11.7 rule 6, plus the fixed action bar); give the environment Banner the staging words and the attribute that marks staging-only output (both AG-10's, from the staging-only branch).
- `--dock-offset` (rule 7) came with ActionBar, the fixed bar's measured size; the measuring hook is the shared `blockSize.ts`. Watch: whether the watermark header counts toward the two (09 §3.8 ranks it); Watermark isn't built yet.
- A notice's words never change while it shows (rule 4): a different message is a different kind, or a new Notice the caller keys.
