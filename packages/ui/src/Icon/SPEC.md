# Icon

## 1. Why it exists
- Needed by: CMP-18 (12 §3.1); 09 §11.3 ("at most about 15 inline SVGs, always beside a word"); 11 §9.
- Screens: SCR-01 and the shell set.
- Not covered by: no icon library is allowed (11 §9.2, NFR-16). Unicode shapes render differently per font, so the status shapes are drawn (CMP-18).

## 2. Anatomy
- Parts: one `<svg>` with `data-component="icon"`, `data-icon`, `data-size` and, for the chevron, `data-direction`.
- Built on: native inline SVG, `aria-hidden="true"`, `focusable="false"`.
- DOM order = reading order: n/a, hidden from assistive tech.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| root | inline-size, block-size | --size-icon-md (20); sm: --size-icon-sm (16) |
| root | stroke-width | --size-icon-stroke-md (1.67); sm: --size-icon-stroke-sm (1.5) |
| root | stroke, fill of filled parts | currentColor (the parent's text token) |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| circle, half-circle, filled-circle, return-arrow, check-circle, filled-triangle, check, dash, cross, circle-slash | The 10 status shapes of 09 §3.5, through StatusChip | n/a | `check` also serves checkbox and tab ticks |
| triangle | Overdue (DueBadge) and warnings | n/a | outlined |
| eye | "Visible to" line | n/a | |
| chevron | Menus, disclosures (down/up), back links (left), row links (right) | n/a | one drawing, turned by `direction` |
| info | InlineMessage | n/a | |
| error | Field's error message, the error summary, the paused notice (11 §9.1 #12) | n/a | "!" in a circle: info turned over |
| spinner | A busy Button (11 §9.1 #15) | n/a | an open arc; Button turns it through motion.css |
| home, goal, target, chart, calendar, message, clipboard, users, insights, tasks, building, grid, cycle, collapse, expand, help, menu, play | The sidebar navigation (RoleNav), its footer buttons and the top bar | n/a | Drawn on the same grid in the same stroke; always beside a word, or beside a tooltip that says it. `collapse` and `expand` are double chevrons (the sidebar's edge control), `help` and `menu` are the top bar's |
| sm / md | sm beside `--text-chip` and `--text-caption`; md beside `--text-ui` and larger | n/a | 11 §13.4 |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | fixed: the size token, both axes | not announced |
| hover, focus-visible, pressed, disabled, pending | n/a: not interactive | colour follows the parent | unchanged | — |
| loading | n/a: inline SVG, nothing loads | — | — | — |
| empty, error and 09 §3.7's other states | n/a: decorative | — | — | — |

## 6. Accessibility
- Role and accessible name: none; always hidden. The adjacent word carries the meaning (09 §10.4).
- Keyboard: n/a. Focus: never focusable (`focusable="false"`).
- Live announcements: none.
- Target size: n/a, not a target. Text spacing: n/a.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| First render | no | fixed box | The size token sets both axes; the drawing is inline, so nothing arrives later |
| sm ↔ md | no | n/a | Chosen by the parent at render, never on state |
| Chevron turning (disclosure open) | no | transform only | `rotate()` changes no geometry |

## 8. Nesting
- Hosts rounded children? no. Is nested? no. Relay? no. Ladder: n/a.

## 9. Motion
- What animates: nothing. The chevron turns instantly; Disclosure may add a transform transition later.
- Reduced motion: nothing to reduce.

## 10. Copy
- n/a: no text.

## 11. Tests
- `Icon.test.ts`: every drawing is hidden, unfocusable, on the 20 px grid, in `currentColor`, with no text; circles and absolute path points stay inside 2.5–17.5; sizes and chevron directions.
- Journeys, probe, axe, nesting check, screenshots: open, with the first screen that uses it.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 11 §9.1: CMP-18's set is used (check and info). 11 §9.1 lists "! in a circle" (error) and a spinner instead. The spinner is added for Button's pending state, and the error shape for Field's error message, its first consumer (5 Dec 2026), so the set is 16 drawings: one over 11 §9.1's 15, inside 09's "at most about 15".
