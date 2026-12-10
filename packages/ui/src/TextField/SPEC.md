# TextField

## 1. Why it exists
- Needed by: CMP-03 (12 §3.1), the primitive under PointerList and ActionItemList. First consumer: the access-code field of SCR-01's persona picker on staging (08 §A4.1a, §A4.9).
- Screens: SCR-01 on staging; then the forms 12 lists.
- Not covered by: React Aria's `TextField` and `Input` have no look.

## 2. Anatomy
- Parts: the field's root (`data-component="text-field"`) · Field's label and guidance · the `<input>` (`data-size`) · Field's error.
- Built on: React Aria `TextField` and `Input`; Field (CMP-20).
- DOM order = reading order: label, guidance, input, error.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| input | min-block-size | --size-control-md (36); sm --size-control-sm (32); both --size-control-touch (44) below 600 px, in tokens.css |
| input | padding | --size-field-md-padding-block (7; sm 5; 9 below 600 px) × --space-3 (12) |
| input | border | --size-border solid --color-border-control (3.30:1 or better); focused --color-accent; invalid --color-danger-text |
| input | border-radius, corner-shape | --radius-control, --corner-shape |
| input | background-color, color | --color-bg-canvas, --color-text |
| input | font | --text-field-family, --text-field, --text-field-weight, --text-field-lh, --text-field-tracking (16/24 below 600 px, so iOS Safari does not zoom) |
| focused | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |

Height equation (D92): 20 + 2 × 7 + 2 × 1 = 36 (sm 32); 24 + 2 × 9 + 2 × 1 = 44 below 600 px (the field padding, --size-field-*-padding-block, differs from the control padding because the line is 24 there, so the height is the size token at every width).

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| text | the default | md | |
| search | filter inputs (SCR-19) | md | `type="search"`, drawn as the others |
| url | LinkListInput | md | `type="url"`, `inputmode="url"` |
| password | a secret: staging's access code (08 §A4.1a) | md | `type="password"`; `autoComplete` passes through, so password managers fill it (WCAG 3.3.8) |
| sm | inside table rows only | 32 | |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | the height equation | its label, then its guidance |
| hover | pointer | nothing: DESIGN.md gives inputs no hover token | unchanged | — |
| focused | any focus, pointer too | border --color-accent and the outward ring (DESIGN.md text-input) | unchanged (colour and outline) | its label |
| invalid | the caller's `errorMessage` | border --color-danger-text; Field's error line | the input unchanged; the field grows by the error line | invalid, then guidance and error |
| long text | a long value | scrolls inside the input | unchanged | — |
| disabled, read-only | — | deferred (§12) | — | — |
| pressed, pending, loading, empty | n/a | — | — | — |

## 6. Accessibility
- Role and accessible name: a native `<input>` (`textbox`, `searchbox`), named by `<label for>`.
- Keyboard: native. Focus: native; the ring shows on any focus, as a caret field needs.
- Description: guidance, then the error (Field). `aria-invalid` while there is an error.
- Paste and password managers: nothing blocks paste; `type="password"` with `autoComplete="current-password"` is what password managers fill (08 §A4.1a; WCAG 3.3.8).
- No `maxlength`: pasted text is never cut silently (CMP-03). `minLength` and `pattern` are not offered either, since the caller validates.
- Target size: 36 at least, 44 below 600 px. Text spacing (1.4.12): a minimum height only.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Typing a long value | no | fixed control height from tokens | The value scrolls inside the input (CMP-03) |
| Focus, invalid | no | colour and outline only | The lint forbids geometry in state selectors |
| The error line | no: the submit's frame | Field (LS-9) | The person's press caused it |

## 8. Nesting
- Hosts rounded children? no. Is nested? no. Relay? no. Ladder: n/a.

## 9. Motion
- None.

## 10. Copy
- The label names the thing to type (09 §9.2). Errors follow 09 §9.5. Placeholders are not offered: they never replace a label (DESIGN.md).

## 11. Tests
- `TextField.test.ts`: a native input named by `<label for>`, text and md by default, the ref on the input; guidance as the description, between label and input; no error until the caller gives one, then `aria-invalid`, the error after the input with its shape, read after the guidance; the browser never blocks a submit and required is `aria-required`; search, url with its keyboard, and password with `autocomplete` and `name`; no `maxlength`, and a type error for it; controlled value; sm.
- Journeys, probe, axe and screenshots: open, with SCR-01.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 12:
  - invalid uses `--color-danger-text` for the border. 12 names `--color-danger-border`, which is 1.88:1 on canvas, too faint to be the input's only boundary (1.4.11 asks 3:1); `--color-danger-text` is 6.57:1.
  - `password` is added for 08 §A4.1a's access code. 12's variants are text, search and url.
  - Focus shows on any focus, pointer too, as DESIGN.md's `text-input` says ("on focus"); 12 lists focus-visible.
- Deferred to their first consumers: disabled (12: paused only), read-only as text (12 §3.0.2), placeholder, the counter (Field). SCR-01 needs none of them.
