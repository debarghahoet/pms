# Field

## 1. Why it exists
- Needed by: CMP-20 (12 §3.1). Every L1 input renders its label, guidance, counter and error through it. The first consumers are TextField (CMP-03) and Select (CMP-07), for SCR-01's persona picker on staging (08 §A4.1a, §A4.9).
- Screens: SCR-01 on staging; then every form screen 12 lists.
- Not covered by: React Aria's `Label`, `Text` and `FieldError` have no look, and each control drawing its own would repeat the layout and the error shape.

## 2. Anatomy
- Parts: label · guidance · the control · error (the `error` Icon at 16 px, then the words). The counter, "(optional)" and "What good looks like ›" are deferred (§12).
- Built on: React Aria `Label`, `Text slot="description"` and `FieldError`, rendered inside the control's own React Aria root (`TextField`, `Select`). That root gives each part its id and joins guidance and error to the control's `aria-describedby`. A Field wrapped around a control from outside would be linked to nothing, so the controls take `label`, `description` and `errorMessage` themselves and render these parts.
- DOM order = reading order: label, guidance, control, error.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| column | gap | --space-1-5 (6: DESIGN.md's label↔control step, under the 16 between fields) |
| label | font, color | --text-label-family, --text-label, --text-label-weight, --text-label-lh, --text-label-tracking; --color-text |
| guidance | font, color | --text-help-family, --text-help, --text-help-weight, --text-help-lh, --text-help-tracking; --color-text-muted |
| error | font, color | the help role; --color-danger-text (6.57:1 on canvas) |
| error icon | size, gap, offset | Icon sm (--size-icon-sm), --space-1-5 to the words (11 §9.2), --space-0-5 down: (20 − 16) / 2 on the first line |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| stacked | every field, for now | the control's | label above, error below |
| reason, long-reason | with TextArea (CMP-04) | — | deferred to their first consumer |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | grows with its text | the control's name, then its guidance |
| invalid | the caller's `errorMessage` | the error line appears under the control; the control is marked invalid | grows by the error line, in the submit's frame | invalid, then guidance and error as the description |
| long text | long label, guidance or error | wraps | grows in block size only | — |
| read-only | — | deferred (12 §3.0.2: label and value as text) | — | — |
| hover, focus, pressed, disabled, pending, loading, empty | n/a: the control's | — | — | — |

## 6. Accessibility
- Role and accessible name: the control's. TextField's input is named by `<label for>`; Select's trigger by its value and its label (React Aria).
- Description: guidance first, then the error, in `aria-describedby` (tested).
- The error shape is hidden; the words carry the meaning, so it is not colour alone (UX-09).
- Live announcements: none. An error is the result of a submit, and the error summary takes focus then (CMP-21, FormShell).
- Text spacing (1.4.12): no fixed heights; every part wraps.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| The error appears or clears | no: the submit's frame (LS-9) | in flow under the control | It is the result of the person's press, so the shift has recent input. Server-only outcomes go to a dialog, not here (D97) |
| Guidance | no | rendered with the field | It never arrives later |

## 8. Nesting
- Hosts rounded children? no. Is nested? no. Relay? no. Ladder: inside a group 6 (DESIGN.md: page form and dialog, label↔control 6).

## 9. Motion
- None.

## 10. Copy
- Errors follow 09 §9.5: what happened, then what to do, one per field. Guidance follows 09 §8.2. Labels use 09 §9.2's terms.

## 11. Tests
- Through `TextField.test.ts` and `Select.test.ts`: the label names the control; guidance is the description; an error marks the control invalid, shows after it with the shape, and joins the description after the guidance; no error node until there is an error.

## 12. Inventory record
- Status: built in part, gate G1a, owner role Build lead.
- Validation: the controls set `validationBehavior="aria"`. Errors come only from the caller's validation (08 §2.6's shared schemas, at submit), so React Aria validates nothing and the browser never shows its own bubble or blocks a submit; `isRequired` is `aria-required`.
- Deferred to their first consumers: the counter (a reserved slot, LS-3, announced politely within 10 % of the limit: PointerList, TextArea); "(optional)" after the label; read-only as text; the "What good looks like ›" link (SCR-04's guidance); the reason and long-reason variants (TextArea). SCR-01 needs none of them.
- 12's token list includes `--space-1`; one step, 6, separates every part, so it is unused.
