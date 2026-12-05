# Link

## 1. Why it exists
- Needed by: CMP-02 (12 §3.1): back links, "Who sees what" (09 §6), row names in tables, and guide and evidence links (09 §8.5, UX-10).
- Screens: SCR-01 and the shell set.
- Not covered by: Button is for actions, not places. A plain `<a>` would skip the app's router; React Aria's Link navigates through `RouterProvider`.

## 2. Anatomy
- Parts: `<a>` (`data-component="link"`, `data-variant`) · text · back: a leading left chevron · standalone with `goTo`: a trailing right chevron · external: the visible suffix " (opens in a new tab)".
- Built on: React Aria `Link` (renders `<a href>`, client-side navigation through `RouterProvider`, `data-hovered`, `data-pressed`, `data-focus-visible`); Icon (`chevron`).
- DOM order = reading order: chevron (hidden), text, suffix, chevron (hidden).

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| root | color | --color-text-link; hover and pressed --color-text-link-hover (print: --color-print-text, in tokens.css) |
| root | border-radius | --radius-2 (DESIGN.md `ring-link`: the ring at offset 2 has radius 4) |
| root | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |
| standalone, back | font | --text-ui-family, --text-ui, --text-ui-weight, --text-ui-lh, --text-ui-tracking |
| standalone, back | min-block-size | --size-target-min (24); --size-control-touch (44) on a coarse pointer |
| inline, external | font | the sentence's (--text-ui or --text-body), inherited |
| chevron | size, colour | Icon md (--size-icon-md), currentColor |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| inline | in running text; the default | n/a: the sentence's line | underlined (1.4.1) |
| standalone | navigation on its own ("Open the guide"); `goTo` for "go to" links ("Who sees what") | 24 at least; 44 on touch | underlined on hover |
| back | "My tasks" above a page title; PageHeader's | 24 at least; 44 on touch | leading left chevron |
| external | `https` evidence and guide links (UX-10) | n/a: inline | `target="_blank"`, `rel="noopener noreferrer"`, the visible suffix; the type requires `https://` |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | the text's | link, its text |
| hover | pointer | --color-text-link-hover; standalone and back gain the underline | unchanged | — |
| pressed | pointer down, Enter | as hover | unchanged | — |
| focus-visible | keyboard | an outward ring | unchanged (outline) | link, its text |
| visited | — | nothing (CMP-02: records are revisited constantly) | — | — |
| long text | — | wraps | grows in block size only | — |
| disabled, pending, loading, empty, error | n/a: a link is never disabled; with nowhere to go, the page shows text | — | — | — |

## 6. Accessibility
- Role and accessible name: native link, named by its visible text (with the suffix, for external links). Chevrons are hidden (Icon).
- Keyboard: Enter follows it. Focus: native.
- Live announcements: none.
- Target size: inline links are exempt (2.5.8's inline exception); standalone and back links are at least 24 px tall, and 44 on a coarse pointer, like every control on a phone (D92). Text spacing (1.4.12): no fixed size.
- Colour: inline links are underlined, so not colour alone (1.4.1). Link text is 6.03:1 on canvas, hover 8.14:1 (DESIGN.md link pairs).

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Hover, pressed, focus | no | colour, underline and outline only | The lint forbids geometry in state selectors; an underline and an outline take no space |
| Navigation | — | n/a: the router's | — |

## 8. Nesting
- Hosts rounded children? no. Is nested? no. Relay? no. Ladder: n/a. Its radius exists only to shape the focus ring.

## 9. Motion
- What animates: nothing. Reduced motion: nothing to reduce.

## 10. Copy
- The text names the destination (09 §9.1), never "click here". "What this means" links name their subject when several share a page ("What this means: transition cycle"). The external suffix is fixed: " (opens in a new tab)".

## 11. Tests
- `Link.test.ts`: a native `<a href>`, inline by default, the ref. External: target, rel, and the suffix in its text and name. Back's leading left chevron and a "go to" link's trailing right chevron, both outside the name. Navigation through `RouterProvider` for an internal link, none for an external one. Type errors for a chevron on a link that isn't standalone and for an external `http` link.
- Journeys, probe, axe and screenshots: open, with SCR-01 and PageHeader.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 12: CMP-02 proposes that a standalone link "reaches `--size-target-min` through its line height", but `--text-ui-lh` is 20, under 24. Standalone and back links set `min-block-size: var(--size-target-min)` instead.
- Decided (5 Dec 2026): on a coarse pointer, standalone and back links are 44 px tall (`--size-control-touch`), matching D92's 44 for controls on phones; 24 stays the floor elsewhere. The query is `(pointer: coarse)`, not the 600 px width tokens.css uses for controls.
- The app needs one React Aria `RouterProvider` (`navigate`, and `useHref` if routes have a base path) around the shell, so links navigate without a page load (AG-10's shell).
- No gap before or after a chevron: in its 20 px box the turned chevron's side bearing is 7.5 to 8 px. That is the chip's visual gap too: 6 px plus the 2 px margin around its 16 px shape.
