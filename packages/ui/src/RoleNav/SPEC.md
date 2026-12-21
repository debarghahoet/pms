# RoleNav

## 1. Why it exists
- Needed by: CMP-65 (12 §3.4): "navigation by basis" (09 §3.1, WI-UX-03). One navigation for every team (UX-24), in a fixed order (WCAG 3.2.3).
- Screens: the shell set (every signed-in screen), inside AppShell's header.
- Not covered by: Link (CMP-02) is a link in content: link colour and underline. A navigation item is ink in the label style, with a current-item mark.

## 2. Anatomy
- **Revision (dashboard frame).** RoleNav is the sidebar's navigation, not the header's row: items arrive in `groups` (a small heading each), every item is an icon and a label (`RoleNavItem.icon`), and the old narrow "Menu" popover is gone: below 1024 px the AppShell shows the whole sidebar as a panel, with this same navigation in it. Where later sections speak of the row, the "Menu" button and its Popover, read "the sidebar" and "the AppShell's panel".
- Parts: `<nav aria-label="Main" data-component="role-nav">` holding a list of groups; each group is a heading (`<p>`, caption size, muted) and a list named by it of items; an item is a React Aria `Link` with an icon (decorative) then the label. The nav holds only the links: the mark, the tour, the collapse control and the person are outside it. `SidebarItem` is a Button in the same row for the sidebar's foot.
- It reads `useShell()`: in the closed pill (only from 1024 px) each item is a 40 round button (radius 20, by the pill's nesting formula) holding its icon alone (the label is the link's `aria-label`, so every link keeps its name) with the kit's Tooltip beside it, outside the pill; the current item is the accent tint with the accent icon and the others are muted (no accent bar on a round button); a group's heading is a 12 hairline whose words stay in the page, visually hidden (none above the first group); in the open sidebar and the narrow panel every item is a row of an icon and its label, and in the panel the current link (or the first) takes focus and following a link closes the panel.
- The current item has a tint, ink and an inset 2 px accent bar at its start; the box does not change with any state.
- DOM order = reading order = the groups' order.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| list | gap | --space-1 |
| link | min-block-size | --size-control-md (36); --size-control-touch (44) below 600 px, in tokens.css |
| link | padding-inline | --space-3 |
| link | border-radius, corner-shape | --radius-control, --corner-shape (the hover fill's and the ring's shape) |
| link | font | --text-label-family, --text-label, --text-label-weight, --text-label-lh, --text-label-tracking (14/20 medium) |
| link | color | --color-text-muted; hover, pressed and current --color-text |
| link | background-color | hover --color-bg-hover; pressed --color-bg-pressed |
| current | box-shadow | inset 0 −(--space-0-5) 0 --color-accent: the 2 px bar |
| focus-visible | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| primary | the header, on every signed-in screen | md; 44 below 600 px | built |
| narrow | below 1024 px: a "Menu" button that discloses the same links in the same order (D95, 09 §10.5) | md; 44 below 600 px | built. Both variants are in the document and the stylesheet shows one (`width < 1024px`), so the header is laid out once. The closed menu's links are not in the document |
| section | a local list at the top of a section with more than one screen | — | not built: no G1a section has two screens yet *(12's proposal)* |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | label plus padding, at least 36 | link, its label |
| hover | pointer | --color-bg-hover fill, ink | unchanged | — |
| pressed | pointer down, Enter | --color-bg-pressed fill, ink | unchanged | — |
| focus-visible | keyboard | an outward ring | unchanged (outline) | link, its label |
| current page | `current.at = 'page'` | ink and the inset accent bar | unchanged | link, its label, "current page" |
| current section | `current.at = 'section'` | as the current page | unchanged | link, its label, "current" |
| item gained or lost | the bases change (UX-02) | the list, at the next load of the session | — | — |
| long label | — | wraps | grows in block size only | — |
| menu open | press "Menu", or Enter or Space on it | the Popover with the links, below the button; focus on the current link, or the first | none: the Popover is out of flow | button, "Menu", expanded; dialog, "Main menu" |
| menu closed | Escape, a press outside, a link followed, or the window widened past 1024 px | the Popover leaves; focus returns to the button (Escape, outside press) or moves to the new page's `<h1>` (a link) | none | button, "Menu", collapsed |
| current item in the menu | `current` | ink and a 2 px accent bar at the link's start (inset shadow) | unchanged | link, its label, "current page" or "current" |

## 6. Accessibility
- Role and accessible name: a `navigation` landmark named "Main"; a list; links named by their labels.
- Current item: `aria-current="page"` on its own page; `aria-current="true"` on another page of its section, so a screen reader doesn't call `/me/access` the Me page.
- Keyboard: Tab through the links; Enter follows one. Focus: native. Narrow: Enter or Space on "Menu" opens it and moves focus to the current link (or the first); Tab moves through the links and stays among them; Enter follows one and closes the menu; Escape closes it and returns focus to the button.
- The button has `aria-expanded`; the open list is a dialog named "Main menu", so the links stay links (a navigation, not an application menu).
- Target size: 36 at least; 44 below 600 px. Text spacing (1.4.12): no fixed width; the list wraps.
- Never colour alone (1.4.1): the current item has the bar as well as ink.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Items appear | no | LS-5 | The items come from the session bootstrap, which resolves before the shell's first paint (11 §11.4 rule 1) |
| The current item changes on a route change | no | §11.13 | Every item is already medium weight, and the bar is an inset shadow, so no box changes size |
| Hover, pressed, focus | no | colour, fill and outline only | The lint forbids geometry in state selectors |
| The row gives way to the button | no | a media query on the two rendered variants | Decided by width before the first paint; nothing is measured in script, so nothing changes after it |
| The menu opens or closes | no | the kit's Popover | Out of flow, positioned from the button; the header keeps its height |

## 8. Nesting
- Hosts rounded children? no. Is nested? yes, in AppShell's header bar, which is square and full width, so no concentric pair applies. Relay? no. Ladder: n/a.

## 9. Motion
- What animates: nothing. Reduced motion: nothing to reduce.

## 10. Copy
- The labels are the caller's, the same for every team (UX-24). The narrow button reads "Menu"; its list is named "Main menu" (`NAV_MENU`).

## 11. Tests
- `RoleNav.test.ts`: the landmark and its name; the list and items in the given order with their hrefs; `aria-current` page, section (`true`) and none; navigation through React Aria's `RouterProvider` with the browser's default prevented; the label style and control height on every item; the current mark is an inset accent shadow and ink, with no size property.
- `RoleNav.test.ts`, the narrow variant: the button closed with none of its links in the document; opened, the same links in the same order with the current one marked and focused (the first when none is current); Escape closes it and returns focus; a link navigates through `RouterProvider` and closes it; the stylesheet swaps the row for the button at `width < 1024px` and marks the current link without a size property.
- In the app (`spa/routing/nav.test.ts`): which items show for which capabilities, and which is current for a path.
- Journeys, probe, axe and screenshots: open, with the shell (AG-12).

## 12. Inventory record
- Status: built (`primary`, `narrow`), gate G1a, owner role Build lead (AG-10, wave 2).
- Differs from 12 and D95: the narrow variant starts below 1024 px, not 600, because the workspace's eight items don't fit beside "PMS" and the person menu on a tablet; and it is a disclosure of links in a Popover, not CMP-14's Menu, so each item is still a link with `aria-current`.
- Differs from 11 §8.2: there, the current item is "ink at weight 500 … the weight changes too". DESIGN.md (authoritative, D96) sets every navigation item in the label style, which is already 500, so the weight can't change. The non-colour mark is the 2 px bar. Both readings keep `font-weight` out of `[aria-current]`, which the lint forbids.
- Differs from 12: `aria-current="true"` on a section's other pages, where 12 says `page` throughout.
- Links are React Aria's `Link`, not CMP-02, whose colour and underline are for links in content.

## UI direction: the Admin menu
- A group's item may be a **menu** (`RoleNavMenu`: `id`, `label`, `icon`, `items`, optional `tour`): one button that holds a short list of links. In the pill it is a flyout (React Aria `MenuTrigger` in the kit's Popover, beside the icon, the links as menu items with their hrefs); where the words show (the open sidebar) it is an expandable group (`aria-expanded`, the links in a nested list, in the page only while open). It opens by itself, and is drawn as holding the current page (`data-holds-current`), when `current` names one of its links. The app uses it once, for **Admin** (People, Departments, Review cycles, Calibration, Grade scale), so an admin's main menu is 8 items.
- There is no hover-opened state any more (13 Dec): the sidebar opens by a click only, so there is no `overlay` in `useShell()` and no `data-compact`. The shell state has `exiting`: the copy leaving while the sidebar opens or closes carries no tour landmark (`data-tour`), so the one that arrives is the only one marked.

## UI direction: an item the product draws itself (the pilot's notifications button)
- `renderItem(item, view)` lets the product stand its own element in an item's place (`view`: `rail`, `panel`, `current`); returning null keeps the ordinary link. The pilot uses it once, for Notifications: `NavBellItem` is the same row as a link (an icon and label in the open sidebar, a 40 round button with a tooltip in the pill) but a button that opens the notifications popover to the item's end side, its top edge level with the item (`BellPanel`, offset 12). In the narrow screen's menu panel the renderer answers null, so the item stays a link to the page. The unread dot is over the icon; the item's own states set the ring behind it.
