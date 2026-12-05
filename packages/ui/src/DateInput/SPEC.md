# DateInput

## 1. Why it exists
- Needed by: CMP-09 (12). First consumer: SCR-04's check-in date (Tech's monthly check-in); then SCR-03, SCR-07, SCR-14 and the others 12 lists.
- Not covered by: React Aria's DatePicker is ruled out (D80: about 28 KB); a bare native input has no Field wiring or look.

## 2. Anatomy
- Field's root (`data-component="date-input"`) · label, with the zone ("(IST)", 09 SCR-14) · guidance, with the range in words · the native input · error.
- Built on: native `<input type="date">` (or `time`), through React Aria's `TextField` and `Input` for Field's wiring; Field (CMP-20).
- DOM order = reading order: label, guidance, input, error.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| input | box, border, focus, invalid, font | TextField's (DESIGN.md text-input) |
| input | inline-size | its own (the date's width), up to the field's |
| input | font-variant-numeric | --font-numeric |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| date | every date | md | `yyyy-mm-dd` |
| time | SCR-22's maintenance start and end only | md | `hh:mm` |
| sm | inside table rows only | 32 | |
| range | two DateInputs, "From" and "To" | — | deferred to its first consumer (§12) |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | 36 (32 sm, 44 below 600 px); the date's width | its label, then the native date semantics |
| focus | any focus | accent border and the ring (as TextField) | unchanged | — |
| picker open | the browser's control | browser chrome, outside the layout | unchanged | the browser's |
| invalid | the caller's `errorMessage` | danger-text border; Field's error | unchanged | guidance, then error |
| disabled, read-only | — | deferred (§12) | — | — |

## 6. Accessibility
- Native semantics, named by its label; `min` and `max` set on the input, and the range also said in the visible guidance, because native pickers don't announce limits consistently (12; tested).
- The caller checks the range and passes 09 SCR-04's message as the error (tested).

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Picker opens | no | browser chrome | Outside the page's layout |
| Error appears | no | Field's | After a submit or a blur: the person's input (LS-6) |

## 8. Nesting
- None.

## 9. Motion
- None.

## 10. Copy
- The label carries the zone: "Check-in date (IST)". The guidance says the range in words, "between Mon 1 Feb and today", and dates shown elsewhere use 09 §9.4's formatter. The input itself shows the browser's locale format, which can't be styled (09 W-03 shows dd/mm/yyyy).

## 11. Tests
- `DateInput.test.ts`: a native date input named by its label, with `min`, `max`, the caller's ref, md, and the range read as its description; the native `yyyy-mm-dd` value is reported; the caller's error after the guidance, and invalid; `time` and sm; a type error for `isDisabled`.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Decided here: the input is as wide as its date, not the field's full width. A `min` or `max` requires `description` in the type, so 12's "the range in words too" is checked (tested).
- Deferred: `range` (timeline filters, SCR-17, SCR-21); disabled and read-only (as formatted text, 09 §9.4), with paused mode.
- Watch: iOS Safari draws an empty date input with no height when its appearance is reset, which is why this input keeps the native appearance inside the kit's border, and centres its value; check on a device.
