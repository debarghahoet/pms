# RoleNav

## 1. Why it exists
- Needed by: CMP-65 (12 §3.4): "navigation by basis" (09 §3.1, WI-UX-03). One navigation for every team (UX-24), in a fixed order (WCAG 3.2.3).
- Screens: the shell set (every signed-in screen), inside AppShell's header.
- Not covered by: Link (CMP-02) is a link in content: link colour and underline. A navigation item is ink in the label style, with a current-item mark.

## 2. Anatomy
- Parts: `<nav aria-label="Main">` (`data-component="role-nav"`, `data-variant="primary"`) · `<ul role="list">` · one `<li>` per item · its link, with `aria-current` on the current item.
- Built on: native `<nav>`, `<ul>`; React Aria `Link` (client-side navigation through `RouterProvider`, `data-hovered`, `data-pressed`, `data-focus-visible`).
- DOM order = reading order = 09 §3.1's order: Tasks, Me, Team, Ratings, Oversight, Programme, Admin. The caller filters by basis and never reorders.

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
| narrow | below 600 px: a "Menu" button with the same items in the same order (D95, 09 §10.5) | touch | not built: needs CMP-14 Menu (AG-09). Until then the items wrap |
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

## 6. Accessibility
- Role and accessible name: a `navigation` landmark named "Main"; a list; links named by their labels.
- Current item: `aria-current="page"` on its own page; `aria-current="true"` on another page of its section, so a screen reader doesn't call `/me/access` the Me page.
- Keyboard: Tab through the links; Enter follows one. Focus: native.
- Target size: 36 at least; 44 below 600 px. Text spacing (1.4.12): no fixed width; the list wraps.
- Never colour alone (1.4.1): the current item has the bar as well as ink.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Items appear | no | LS-5 | The items come from the session bootstrap, which resolves before the shell's first paint (11 §11.4 rule 1) |
| The current item changes on a route change | no | §11.13 | Every item is already medium weight, and the bar is an inset shadow, so no box changes size |
| Hover, pressed, focus | no | colour, fill and outline only | The lint forbids geometry in state selectors |

## 8. Nesting
- Hosts rounded children? no. Is nested? yes, in AppShell's header bar, which is square and full width, so no concentric pair applies. Relay? no. Ladder: n/a.

## 9. Motion
- What animates: nothing. Reduced motion: nothing to reduce.

## 10. Copy
- The labels are 09 §3.1's: Tasks, Me, Team, Ratings, Oversight, Programme, Admin. The same for every team (UX-24).

## 11. Tests
- `RoleNav.test.ts`: the landmark and its name; the list and items in the given order with their hrefs; `aria-current` page, section (`true`) and none; navigation through React Aria's `RouterProvider` with the browser's default prevented; the label style and control height on every item; the current mark is an inset accent shadow and ink, with no size property.
- In the app (`spa/routing/nav.test.ts`): which items show for which capabilities, and which is current for a path.
- Journeys, probe, axe and screenshots: open, with the shell (AG-12).

## 12. Inventory record
- Status: built (`primary`), gate G1a, owner role Build lead (AG-10, wave 2).
- Differs from 11 §8.2: there, the current item is "ink at weight 500 … the weight changes too". DESIGN.md (authoritative, D96) sets every navigation item in the label style, which is already 500, so the weight can't change. The non-colour mark is the 2 px bar. Both readings keep `font-weight` out of `[aria-current]`, which the lint forbids.
- Differs from 12: `aria-current="true"` on a section's other pages, where 12 says `page` throughout.
- Links are React Aria's `Link`, not CMP-02, whose colour and underline are for links in content.
