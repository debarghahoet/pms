# InlineMessage

## 1. Why it exists
- Needed by: CMP-32 (12). First consumers: SCR-04 (the old manager's draft notice; a guardrail's warning; a window-closed error) and SCR-05 (the locked record, UX-20).
- Not covered by: Banner is full-width under the header and decided at load (11 §11.7); a message about one part of the content belongs beside it.

## 2. Anatomy
- The box (`data-component="inline-message"`, `data-variant`, `data-tone`; `role="status"` only when `live`) · the message: the shape (none for `notice`), then the words · the actions, if any.
- Built on: native `div`; Icon (CMP-18); Buttons from the caller (CMP-01).
- DOM order = reading order: shape, words, actions.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| box | padding; gap | --space-3; --space-2 between the words and the actions, and between rows |
| box | border, background, text | --size-border solid --color-{info,warning,danger}-border; -bg; -text (pairs info-on-bg, warning-on-bg, danger-on-bg, 4.5:1 checked) |
| box | radius | --radius-8 (DESIGN.md rounded.8: inline alerts) |
| words | font | --text-ui* (14/20) |
| shape | size, gap | 20 px beside 14/20 text, no offset; --space-1-5 to the words (11 §13.4) |
| actions | gap | --space-2 |

## 4. Variants and sizes
| Variant | Tone | Shape | When to use |
|---|---|---|---|
| info | info | info | a fact about the content |
| warning | warning | △ (11 §9.1 #11) | a guardrail's warning, "Not today" |
| error | danger | ! in a circle (#12) | 403, window closed (09 §9.5); not network, pause or read-only (the notice bar, D97) |
| locked | info | info | "Submitted [date time] IST. Locked. To correct it, choose Amend (a reason is needed)" (09 §3.7, UX-20) |
| notice | info | none | a page-level notice 09 §3.8 doesn't list (SCR-04's old manager's draft, SCR-07's two, §4.7) |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| with the page | known at load | renders in the first paint (LS-1) | its text | read in page order |
| after an action | the caller renders it with `live` | inserted in the action's frame (LS-9) | grows: the person's own action | politely, as a status |
| long text | — | wraps, never truncates (1.4.12); the actions go under the words | grows | — |

## 6. Accessibility
- Never colour alone (UX-09): the shape and the words. Information leads with its words; `notice` has no shape, as information banners have none (11 §9.1).
- `live` gives `role="status"` only for a message an action brings (12); a message known at load has no role, so it isn't read twice.
- The text stays the caller's: inputs are kept after any failure (09 §3.7).

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Known at load | no | LS-1 | in the first paint |
| After an action | no | LS-9 | in that action's frame; a server-only outcome goes through a dialog first |

## 8. Nesting
- Radius 8, inset 1 + 12 = 13 ≥ 8: its buttons keep their own radius (own).

## 9. Motion
- None.

## 10. Copy
- 09 §9.5's pattern: what happened, then what to do; never a raw error code (UX-33). The caller maps 08 §15.3's codes (`FORBIDDEN`, `WINDOW_CLOSED`, `RATE_LIMITED`, `UPSTREAM_UNAVAILABLE`) to 09's words.

## 11. Tests
- `InlineMessage.test.ts`: each variant's tone and shape (none for `notice`) with its words; no role at load, a polite status with `live`; actions after the words, in reading order.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 12: radius 8, not `--radius-card` (DESIGN.md's rounded.8 is for inline alerts, as ErrorSummary). The error shape is "!" in a circle, not ✕: 11 §9.1 gives #12 to error messages and ✕ to "Missed". `locked` takes the info shape; `notice` has none (11 §9.1: information banners have no icon).
- Decided here: the colours are Banner's (the tone's text on its background), so a notice reads the same under the header and in the content.
