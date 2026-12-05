# DiffList

## 1. Why it exists
- Needed by: CMP-54 (12 §3.3); 09 SCR-13's "Changes" tab and WI-UX-12 ("versions with preview and diff"); SCR-20's operational values.
- Screens: SCR-13, SCR-20.
- Not covered by: SummaryList shows current values, not what changed; DataTable is too heavy for a short list of sentences.

## 2. Anatomy
- Parts: `<ul role="list" data-component="diff-list">`; per change an `<li data-kind>` with the marker word, the item, an optional note line and, for settings, a who-and-when line. With no changes, a `<p>` with the caller's sentence.
- Built on: native `<ul>`.
- DOM order = reading order: yes.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| list | gap between changes | --space-2 |
| list, empty | type | --text-ui (+ -lh, -weight, -tracking), --color-text |
| marker | weight | --font-weight-medium |
| note, who and when | type | --text-help (+ …), --color-text-muted |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| version | programme versions (SCR-13) | n/a | marker, item, optional note |
| settings | operational values (SCR-20) | n/a | the same list with `by` (who and when); no separate prop |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | data | — | grows with the list | "Added: …", "Removed: …", "Changed from … to …: …" |
| no changes | empty list | the caller's sentence ("No changes from version 3") | one line | the sentence |
| long text | data | wraps, never truncated | grows downward | in full |
| hover, focus-visible, pressed, disabled, pending, selected | n/a: not interactive | — | — | — |
| loading | n/a: renders with its version's data (LS-1) | — | — | — |

## 6. Accessibility
- Role and accessible name: a list (kept with `role="list"`, since Safari drops it when bullets are removed); each change starts with a word, not a colour (09 SCR-13).
- Keyboard and focus: n/a. Live announcements: none.
- Target size: n/a. Text spacing (1.4.12): no fixed sizes.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| First render | with the tab's data | LS-1 same commit | The list renders with its version's data |

## 8. Nesting
- Hosts rounded children? no. Is nested? in a tab panel or card. Relay? no. Ladder: one rung, --space-2 between changes; lines inside a change touch.

## 9. Motion
- None.

## 10. Copy
- Markers from 09 SCR-13. "Changed from 14 days to 21 days: Acknowledgement window" puts the marker first, like "Added:" and "Removed:". SCR-13's header sentence is the screen's.

## 11. Tests
- `DiffList.test.ts`: word markers for all three kinds; note and who-and-when lines; the no-changes sentence; list semantics kept.
- Journeys, probe, axe: open, with SCR-13 (G1a) and SCR-20.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Not built: `--font-mono` for config keys (CMP-54 marks it a proposal, "if shown").
