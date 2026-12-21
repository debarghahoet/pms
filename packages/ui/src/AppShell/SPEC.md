# AppShell

## 1. Why it exists
- Needed by: CMP-64 (12 §3.4): WI-LL-21's "SPA shell" and WI-UX-03's parts; 11 §8.2 (the top bar) and §11.4 (fixed shell geometry); D97's bottom notice bar (11 §11.7).
- Screens: every signed-in screen (shell set) in the `signed-in` variant; SCR-01 and the outcome pages in `minimal`.
- Not covered by: nothing else frames a page. The router's root layout routes render it (08 §2.6).

## 2. Anatomy
- **Revision (dashboard frame).** The signed-in frame is a dashboard: a fixed sidebar beside a content column, on a tinted canvas. Sections 3 to 9 still describe the top bar's geometry (now the content column's sticky top bar, `.topbar`, same 56 px equation); where they say "header" read "top bar", and where they say the navigation sits in the bar read "the sidebar".
- Parts, `signed-in`: root (`data-component="app-shell"`, `data-variant`, `data-nav="expanded|collapsed"`, `data-moving`) · skip link · from 1024 px the sidebar (`data-component="sidebar"`), one of two parts: the **pill** (closed: `data-collapsed="true"`; the mark as the "Open sidebar" button, the navigation's icons as 40 round buttons, a divider, the person's avatar) or the **open sidebar** (`data-collapsed="false"`; the "PMS" mark and the product word, the "Close sidebar" icon button at the row's end, the navigation with every label, the person block at the foot, which also holds the tour and Help) · the content column: BannerStack across its top, the sticky `<header>` top bar (Menu button below 1024 px, the section's name as a label, the `status` chip, Help, and below 1024 px the avatar, the app's `person('bar')`), `<main id="main" tabindex="-1">` with a content box starting at the gutter · NoticeBar, always, fixed at the bottom of the content column.
- Below 1024 px there is no sidebar in the page: the top bar's Menu button opens it as a panel from the start edge, with the open sidebar's look (the mark row with a close button, the items with their labels, the person menu at the foot) (React Aria ModalOverlay, Modal and Dialog named "Main menu": focus moves in to the current link, Escape, the scrim and the close button close it, the page behind is inert and its scroll held, focus returns to the button). Only one of the sidebar, the panel and a closed page holds the navigation at a time.
- Files: `AppShell.tsx` composes the frame and holds its state and its motion; `TopBar.tsx` is the bar, `SidebarBody.tsx` what the open sidebar, the panel and the pill hold, `ShellParts.tsx` the brand, the open button, the close button, the stand-in rows and the navigation's scroll area, and `shell.ts` the context, the shared words (`NAV_MENU`, `SIDEBAR_BUTTON`, `PANEL_CLOSE`), `ShellPlacement` and the `useWide` hook. The icon-only buttons (Menu, Close sidebar, Close menu) are named by `aria-label` and by a Tooltip with the same words. The open button shows the mark's letters, so its name starts with them: "PMS, open sidebar" (WCAG 2.5.3 label in name, axe `label-content-name-mismatch`); its tooltip is "Open sidebar".
- `minimal`: "PMS" and Help in a top bar only. `pending`: the signed-in frame's shape with stand-in rows, while the session loads.
- **A floating pill, opened from the mark (13 Dec; ui-standards 3.7c to 3.7f).** Closed is the default. From 1024 px the pill is fixed 12 (`--space-3`) from the window's top and start edges, 56 wide (`--pill-size`: a 40 round button and 8 of padding each side, the 1 border included), as tall as what it holds and never the window's height (`max-block-size` 100svh less 24: it stops 12 above the bottom edge and the icons scroll inside it, in the kit's ScrollArea), radius 28 (`--nest-r`: the buttons' 20 plus the 8 of `--nest-inset`; the buttons use the nesting formula), the surface colour, a 1 border, `--shadow-1`. It never opens on hover: pointing at the nav icons shows only their tooltips, beside the pill. Pointing at or focusing the mark (`[data-hovered]`, `[data-focus-visible]`) cross-fades it, by opacity at `--motion-fast`, into the open-sidebar icon: the button's look then; its tooltip is "Open sidebar" and its name "PMS, open sidebar". A press opens the full sidebar: 256 wide from the top of the window to the bottom, the surface colour, one end border. The choice is `localStorage` `pms.nav.collapsed` (`0` = open; absent or the older `1` = the pill), read at the shell's first render so the first paint is final. `--layout-sidebar-size` (256 open, 68 as a pill = 12 + 56, from 1024 px; 0 otherwise) is the content column's start margin, and the notice bar's and a form's fixed action bar's start inset; the content then starts the gutter (32) after it (`.content` is never centred away from its start).
- Built on: native `<a>`, `<header>`, `<main>`; React Aria `Link`, `Button`, `ModalOverlay`, `Modal`, `Dialog`; RoleNav and SidebarItem; BannerStack and NoticeBar. GlobalSearch (CMP-66) waits.
- DOM order = reading order: skip link, sidebar, banners, top bar, main, notice bar, then the panel's portal when open. The shell's last child is the PageScrollbar (`data-component="page-scrollbar"`, `aria-hidden`, fixed, 4 px): the ScrollArea's thumb for the document, in every variant.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| root | min-block-size | 100svh |
| skip link | position, z-index | fixed, --z-skiplink |
| skip link | inset, padding | --space-2; --size-control-md-padding-block, --space-4 |
| skip link | border, radius, fill, colour | --size-border --color-border-strong, --radius-control, --color-bg-canvas, --color-text-link |
| skip link | font | --text-label-* |
| skip link | transform | translateY(−100% − --space-4) until `:focus-visible`, then none |
| header | z-index | --z-sticky |
| header | min-block-size | --layout-header-height (56) |
| header | padding-inline | --layout-gutter (32; 24 from 600 px, 16 below, in tokens.css) |
| header | border-block-end, background | --size-border solid --color-border, --color-bg-canvas |
| bar | max-inline-size | --layout-content-max (1280) |
| bar | padding-block | --size-header-padding-block, then that less --size-border (10 + 36 + 9 + 1 = 56; 6 + 44 + 5 + 1 below 600 px) |
| bar | column-gap | --space-6 |
| "PMS" | font, colour | --text-card-title-* (16/24 medium), --color-text |
| "PMS" | min-block-size, radius | --size-control-md, --radius-2 (the ring's curve) |
| end group | gap | --space-2 |
| main | padding-inline | --layout-gutter |
| main | padding-block-end | calc(var(--dock-size, 0px) + var(--dock-offset, 0px)): the notice bar's and a form's fixed action bar's measured sizes, which NoticeBar and ActionBar write (*local*; AG-00's fixed action bar) |
| content | max-inline-size, padding-block | --layout-content-max, --space-8 |
| html | --header-size, --dock-size, --dock-offset | declared at 0px (*local*); the measured sizes are written inline on the root, which wins: the header's by the shell, the notice bar's by NoticeBar, a form's fixed action bar's by ActionBar |
| html | scroll-padding-block | var(--header-size, 0px) calc(var(--dock-size, 0px) + var(--dock-offset, 0px)) |
| focus-visible | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| signed-in | every signed-in screen | md; 44 below 600 px | navigation required; search and person menu are slots |
| minimal | SCR-01 and the outcome pages | md | "PMS" and Help only; the types refuse navigation, search and a person menu |
| pending | the session bootstrap, after 300 ms | — | `minimal` with no page: a header-shaped skeleton (12 CMP-64 states) |
| print | via PrintLayout (CMP-70) | — | not built: CMP-70 is skipped in wave 2 |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render, after the session bootstrap | — | the header is 56 unless its items wrap | — |
| loading the bootstrap | the layout route's pending state | the header frame with "PMS" and an empty `<main>` | the same 56 | — |
| skip link focused | Tab from the top | the link slides into view | none: fixed, out of flow | "Skip to main content, link" |
| notice arrives or leaves | the caller's `Notice` (paused, read-only, network) | NoticeBar, rendered once, replaces its notice; `--dock-size` and `<main>`'s end padding follow | the document grows or shrinks at its end only | once, by NoticeBar's live regions: paused as an alert, the others as status |
| notice text wraps | a narrower window | `--dock-size` follows NoticeBar's ResizeObserver | end padding only | — |
| header items wrap | a very long name beside the navigation | the header grows; `--header-size` follows | a floor of 56 | — |
| navigation collapses | the window is narrower than 1024 px | RoleNav shows its "Menu" button in the row's place, by a media query alone | the same 56: decided before the first paint, never after it | — |
| hover, focus on "PMS" | pointer, keyboard | underline; an outward ring | unchanged | link, "PMS" |

## 6. Accessibility
- Landmarks: `banner` (the header), `navigation` (RoleNav, "Main"), `main` (exactly one), and `search` once GlobalSearch lands.
- Skip link: the first stop on every page. Activated, it focuses `<main>` (`tabindex="-1"`) itself, so no `#main` enters the URL or the history.
- Focus not obscured (2.4.11): `scroll-padding-block` on the root keeps a focused element clear of the sticky header, the notice bar and a form's action bar, using their measured sizes (11 §15.5).
- Route changes (11 §15.2): the router moves focus to the page's `<h1>` and announces its title; the shell itself stays mounted, so the skip link stays the first stop.
- `lang="en-IN"` is on `<html>` (index.html, 09 §10.2).

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| First paint | — | §11.4 rule 1 | The signed-in layout's route waits for the session bootstrap, so the header and its items paint once (LS-5) |
| Bootstrap slower than 300 ms | yes | §11.4 rule 4 | The pending shell has the same header geometry and an empty `<main>` |
| Route change | yes | §11.4 rule 4 | Only `<main>`'s contents swap; the header, banners and bar stay |
| Notice arrives, wraps or leaves | yes | §11.7 rules 2, 4 and 6 | The bar is fixed; `<main>`'s end padding grows or shrinks at the document's end, which moves nothing above it |
| Skip link appears | no | out of flow | Fixed, and revealed by `transform` |
| Scrollbar appears | no | LS-7 | There is no native bar and no gutter: the root hides it (`scrollbar-width: none`, the app's base layer). The shell mounts the kit's PageScrollbar once, a fixed 4 px thumb that takes no layout space |

## 8. Nesting
- Hosts rounded children? no: the header, banners and main are full width and square. Is nested? no. Relay? no. Ladder: n/a.

## 9. Motion
- Only transform and opacity, from the `--motion-*` tokens (ui-standards 3.7f and Motion). Opening: the open sidebar slides in from the start edge (`transform`, `--motion-slow`, `--motion-ease`) while the pill fades out (`opacity`, `--motion-base`, `--motion-ease-exit`); the content column's new start is laid out at once and the shell draws it where it was (`--flip-offset`, written on the column) then lets it go to zero (FLIP, `data-flip="start"` then `"run"`, `transform` only), so nothing animates a layout property. Closing is the same in reverse: `--motion-base` and `--motion-ease-exit`. While the two parts cross both are in the page, the leaving one inert, hidden from assistive tech and without tour markers; `data-moving` on the root clips what is drawn past the window's end and hides a form's fixed action bar (it would be fixed to the moving column) until the move is over. Keyboard focus moves with the press: from the mark to the close button and back.
- Reduced motion: the tokens are 0, so the shell cuts (one part at a time, no phases). On first paint nothing animates: the remembered shape is the first frame. The mark's swap is a cross-fade on opacity at `--motion-fast`.

## 10. Copy
- "PMS" and "Skip to main content" only. No brand name in the chrome (12 CMP-64).

## 11. Tests
- `AppShell.test.ts`: the skip link is the first focusable element and focuses `<main>` without changing the URL; banner, navigation and exactly one main landmark holding the page; "PMS" links to the home it is given; RoleNav's "Menu" button sits in the header, closed, with none of its links in it; no navigation in `minimal`; DOM order skip link, header, banner stack, main, notice bar; no banner stack without banners, and the notice bar's empty live regions before any notice; one notice bar element while notices come and go; `--header-size` written on mount, followed through a resize, and removed on unmount; the measure without a ResizeObserver; type errors for navigation in `minimal` and for `signed-in` without it. From the module: the components layer; `<main>`'s end padding verbatim; the root's scroll padding; the sticky header with its 56 px equation; the skip link revealed by `transform` alone; the 1280 content box between gutters. NoticeBar's own measure and placement are Banner's tests.
- In the app (`spa/router.test.ts`): one `main` on every route, signed in or not; the bootstrap before the first paint; the notice bar from the system store.
- Journeys, probe, axe and screenshots: open, with the shell journeys (AG-12).

## 12. Inventory record
- Status: built (`signed-in`, `minimal`, pending), gate G1a, owner role Build lead (AG-10, wave 2).
- Slots waiting for AG-09: GlobalSearch (CMP-66), Help and the person menu (CMP-14 Menu). The narrow navigation (D95) is built in RoleNav, at 1024 px, not 600: eight items don't fit beside "PMS" and the person menu below it. SessionDialog (CMP-56, D97) is the session flow's, in the app. The print variant waits for CMP-70.
- `--dock-offset` (11 §11.7 rule 7) came with ActionBar: the root's end scroll padding adds it, and `<main>`'s end padding too, since the action bar is fixed at every width (AG-00's decision). `blockSize.ts` holds the one measuring hook, which NoticeBar, ActionBar and the shell all import.
- `--header-size` is new *(local)*: 11 §11.7 measures only the bar, but the sticky header hides a focused element just the same (2.4.11).
- Not built: the header's `--shadow-1` "when scrolled" (12's proposal); the header has its hairline instead, which needs no scroll listener.
- To settle: 09 §3.9 makes search "the second stop in the tab order, after the skip link", but 11 §8.2 draws it after "PMS" and the navigation. The slot follows the drawing, so DOM order matches what is seen (2.4.3).
- In the pill every control is a 40 round button: the mark, the navigation's links and the person (the avatar alone); each keeps its name as an `aria-label` and has a tooltip beside it (`placement="end"`). Group headings are a hairline; their words stay in the page, visually hidden, as the lists' names.

## UI direction: no empty top bar; the tour and Help in the person menu
- From 1024 px the signed-in shell draws **no top bar** unless it has a state chip (viewing as someone) or search to hold: the tour and Help are entries of the person menu (the app's `person`), so the sidebar fits 800 high with the Admin group open (SidebarFit.test.ts), and the section is the page's own header. The first thing under the staging line is the page header, so no 56 px is spent on every page; `--header-size` is 0 then. Below 1024 px, and in the minimal frame, the bar is as before.
- The environment banner (`kind="environment"`) is one compact line (13/20, 4 px block padding); its words and `data-staging-only` marker are unchanged.

## UI direction: the bell and its popover (the pilot, 21 Dec; ui-standards 3.8a, 3.9)
- `actions` is the narrow bar's alone. From 1024 px it draws nothing, and the bar is drawn only for a state chip or search, so the bell never costs the 56 px; the product puts the bell in the sidebar there (RoleNav's `renderItem` and `NavBellItem`).
- `ShellBell` is the phone's bell: an icon button with the unread **dot** (`BellGlyph`, a disc a third of the icon, out of flow, ringed in the surface; no number, no badge) that opens `BellPanel` hung from the bar: as wide as the bar (`triggerRef` is the bar, `containerPadding` 0), at most 80% of the screen high. `BellPanel` is the kit Popover holding a Dialog, so React Aria moves focus in, closes on Esc and an outside press, and returns focus to the bell (which takes focus as it opens, for browsers that do not focus a pressed button). It grows from the bell: transform origin at the bell (the bar's panel measures it), scale 0.96 to 1 with a fade at `--motion-base`; it leaves by the Popover's fade. `--bell-ring` is the surface under the dot, set by the control's own states.
- Not built: a count in the dot. The number is in the popover's header and in the control's accessible name.
