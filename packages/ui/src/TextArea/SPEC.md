# TextArea

## 1. Why it exists
- Needed by: CMP-04 (12). First consumers: SCR-04's pointers and concern, and SCR-05's acknowledgement note (Tech's monthly check-in).
- Not covered by: TextField is one line; a bare `<textarea>` has a fixed height (11 §11.2, 1.4.12).

## 2. Anatomy
- Field's root (`data-component="text-area"`) · label · guidance · the box · error.
- Built on: React Aria `TextField` and `TextArea`; Field (CMP-20).
- DOM order = reading order: label, guidance, box, error.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| box | everything but height | TextField's (DESIGN.md text-input) |
| box | min-block-size | 3 lines + 2 × --size-control-md-padding-block + 2 × --size-border: 3 × 20 + 14 + 2 = 76 (92 below 600 px) |
| box | field-sizing | content: it grows with its text |

## 4. Variants and sizes
| Variant | When to use | Notes |
|---|---|---|
| grow | every multi-line answer; the only one | at least 3 lines *(proposal, 12)*, then its text's height |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | 3 lines at least | its label, multi-line text box |
| focus | any focus | accent border and the ring (as TextField) | unchanged | — |
| typing | the person | grows a line at a time | grows (LS-6: their input) | — |
| invalid | the caller's `errorMessage` | danger-text border; Field's error | unchanged | its description: guidance, then error |
| disabled, read-only | — | deferred (§12) | — | — |

## 6. Accessibility
- A `textarea` named by its label, described by its guidance and then its error (tested).
- Enter adds a line; Ctrl+Enter, or Cmd+Enter on a Mac, submits its form through `requestSubmit()`, so the form's own validation runs (09 §10.2, 2.1.4; tested).
- Never a fixed height, so text spacing (1.4.12) and zoom only make it taller.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Growing | no | LS-6: the person's input | Each line comes from their typing |
| A value set from outside (a draft loads) | yes | LS-1 | The draft comes with the page's response, so the box has its height at first paint |

## 8. Nesting
- None.

## 9. Motion
- None: the height changes with the text, never animated.

## 10. Copy
- Plain text, with "- " bullet lines (UX-10, 09 §8.5). Optional fields say "(optional)" in the label.

## 11. Tests
- `TextArea.test.ts`: a multi-line text box named by its label, with the caller's ref; Enter isn't taken, while Ctrl+Enter and Cmd+Enter each submit once; guidance, then error, and invalid; without `field-sizing` it sets its height from its scroll height, and with it leaves the height alone; type errors for `isDisabled` and `maxLength`.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Fallback *(as 12 infers)*: where `CSS.supports('field-sizing', 'content')` is false, it sets its height from its scroll height after every input and render, through the CSSOM, which the CSP allows. The 3-line floor stays in CSS.
- For FormShell: 09 §10.3 has Ctrl+Enter submit "from any field". FormShell's form-level handler must skip events whose default is already prevented, or a TextArea's Ctrl+Enter submits twice.
- No drag handle (`resize: none`): it grows by itself, and dragging would fix its height.
- Deferred, as for TextField: disabled and read-only (decided with paused mode), the counter and its limit, and `--text-body` for long answers (self-review and feedback, G2 onwards).
