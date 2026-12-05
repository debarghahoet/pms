# Popover

## 1. Why it exists
- Needed by: CMP-15 (12 §3.1), the shared surface under Menu, Select, ComboBox and PersonPicker (09 §3.1, §11.3).
- Screens: every signed-in screen (shell set).
- Not covered by: Dialog is modal and centred; each owner drawing its own surface would repeat the nesting maths four times.

## 2. Anatomy
- Parts: surface (`data-component="popover"`), holding the owner's content. No arrow (CMP-15: an arrow adds a nesting edge case and no meaning).
- Built on: React Aria `Popover` (positioning, portal, Escape, outside press, `data-placement`, `data-entering`, `data-exiting`).
- DOM order = reading order: the surface is portalled to the end of `<body>`; React Aria keeps it next to its trigger for assistive tech and focus.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| surface | background-color, color | --color-bg-canvas, --color-text |
| surface | border | --size-border solid --color-border |
| surface | border-radius | --nest-r = --radius-popover (10) |
| surface | padding | calc(--nest-inset − --size-border) = 4 − 1 = 3 (rule S1) |
| surface | box-shadow | --shadow-2 |
| surface | z-index | --z-popover (inline, replacing React Aria's 100000) |
| surface | motion | --motion-fast, --motion-ease; exit --motion-ease-exit |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| one | every floating list or panel | n/a: its contents set it | width and height from content; React Aria caps the height to the viewport and the surface scrolls |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| closed | default | not rendered | none | — |
| entering | the owner opens it | opacity 0 → 1, a 4 px rise (`--space-1`) toward its trigger | the content's; transform only | the owner's role (menu, listbox, dialog) |
| open | — | — | unchanged | — |
| exiting | Escape, outside press, selection | opacity 1 → 0 | unchanged | focus returns to the trigger |
| hover, pressed, focus-visible, disabled, pending | n/a: the surface is not interactive; its children are | — | — | — |
| loading, empty, error | the owner's (ListBox's empty state) | — | — | — |

## 6. Accessibility
- Role and accessible name: none of its own; the owner's content carries them (CMP-15).
- Keyboard: Escape closes (React Aria). Focus containment and return belong to the owner; with a `Dialog` inside, React Aria contains and returns focus (tested).
- Live announcements: none.
- Target size: n/a. Text spacing (1.4.12): no fixed size; the surface grows and scrolls.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Open, close | no (input) | overlay | Portalled and absolutely positioned: it never takes space in the flow (tested: not inside the trigger's parent) |
| Entry motion | no | transform and opacity only | No geometry property animates |

## 8. Nesting
- Hosts rounded children? yes: `--nest-r: var(--radius-popover)` (10), `--nest-inset: var(--space-1)` (4); DESIGN.md pair `popover-menu-item`, 10 − 4 = 6 → `--radius-6`. Children use `max(var(--radius-2), calc(var(--nest-r) - var(--nest-inset)))`; `design/nesting.test.ts` checks the pair and the padding.
- Is nested? no: it floats.
- Relay? no.
- Ladder: n/a, it has one child list.

## 9. Motion
- What animates: opacity and transform, `--motion-fast` with `--motion-ease`; exit opacity with `--motion-ease-exit` (11 §7.4).
- Reduced motion: tokens.css sets every duration to 0 ms.

## 10. Copy
- n/a: the owner's.

## 11. Tests
- `Popover.test.ts`: closed until opened; opens on the trigger with the owner's content and `data-placement`; stacks at `--z-popover`; renders outside the trigger's flow; Escape closes and returns focus; `closeOpenPopovers()` closes a trigger's popover, asks a controlled one's owner, and leaves a closed one alone.
- `design/nesting.test.ts`: the 10, 4 → 6 pair, the outer radius and the S1 padding.
- Journeys, probe, axe, the geometry check (§12.5) and screenshots: open, with Menu and Select.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Decided (AG-00, 5 Dec 2026): an overlay opened from another stacks above it, so `--z-popover` is now 40, above `--z-dialog` (30); only `--z-skiplink` (50) is higher. A Menu, Select or ComboBox popover inside a form dialog (CMP-16) renders above the dialog, though React Aria portals both to `<body>`. Changed in `design/DESIGN.md` and the generator's check (g) baseline; 11 §7.3 still lists popover 30 and dialog 40.
- A dialog that opens on its own while a popover is open (the session warning, CMP-56) would sit under that popover. So each open Popover registers how to close itself: its owner's state (`OverlayTriggerStateContext`, from Select, MenuTrigger or DialogTrigger) or, when controlled, `onOpenChange(false)`. `closeOpenPopovers()` closes them all, and SessionDialog calls it as it opens (decided 5 Dec 2026). A popover opened with `defaultOpen` and no owner can't be closed from outside; the kit has none.
- The 8 px gap to the trigger is React Aria's default `offset`, equal to `--space-2`; a JS prop can't read the token.
