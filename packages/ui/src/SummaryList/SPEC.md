# SummaryList

## 1. Why it exists
- Needed by: CMP-30 (12 §3.2); 09 SCR-06 (RPT-01 header tiles, "The tile help explains each count in one sentence"), SCR-18, SCR-19, SCR-22, SCR-34.
- Screens: SCR-02, SCR-03, SCR-06, SCR-07, SCR-13, SCR-14, SCR-16, SCR-18, SCR-19, SCR-22, SCR-25, SCR-27, SCR-28, SCR-31, SCR-34, SCR-38, SCR-39.
- Not covered by: DataTable is for many records with columns; this is one record's facts or a few counts.

## 2. Anatomy
- Parts: `<dl data-component="summary-list" data-variant>`; per item a `<div>` group of `<dt>` term, `<dd>` value and an optional second `<dd>` help sentence.
- Built on: native `<dl>`.
- DOM order = reading order: yes. Tiles keep the label before the figure in both.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| list | gap between fields | --space-3 (12; ui-standards 2, items in a list) |
| group | gap inside: label to value, stacked or side by side | --space-1 (4; ui-standards 2, lines of one item) |
| term | type | --text-label (+ -lh, -weight, -tracking), --color-text |
| value | type | --text-ui (+ …), --color-text; empty: --color-text-muted |
| tile value | type | --text-figure (+ …), --text-figure-numeric |
| help | type | --text-help (+ …), --color-text-muted |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| rows | label and value pairs (request summary, person, system values, rating details) | n/a | stacked below 600 px; label beside value from 600 px on one subgrid (1fr : 2fr) |
| tiles | counts (RPT-01 header tiles, HomeSummaryPanel, TaskGroupCard) | n/a | wrap; not buttons (CMP-30 proposal) |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | data | — | grows with text | term then value |
| empty value | `value` empty (0 is a value) | "None yet" (05 RPT-01), muted; wording overridable | one line | "None yet" |
| long text | data | wraps (`overflow-wrap: anywhere`), never truncated | grows downward only | in full |
| hover, focus-visible, pressed, disabled, pending, selected | n/a: not interactive | — | — | — |
| loading | n/a: commits with its page's data (LS-1) | — | — | — |
| error, locked and 09 §3.7's others | n/a: the page's | — | — | — |

## 6. Accessibility
- Role and accessible name: `<dl>` term–description semantics; each figure is read with its label.
- Keyboard and focus: n/a. Live announcements: none.
- Target size: n/a. Text spacing (1.4.12): no fixed sizes; text wraps.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| First render | with the page | LS-1 same commit | The list renders with its data, never into an existing page |
| Tile figure changes | with the page | LS-3 reserved slot | Tabular numerals with `min-inline-size: 5ch` |

## 8. Nesting
- Hosts rounded children? no. Is nested? usually in a Card, whose inset ≥ its radius. Relay? no.
- Ladder: the card line's first two rungs (8 < 16); the Card supplies the third (20).

## 9. Motion
- None.

## 10. Copy
- Terms and values are the screen's (09 §9); counts arrive formatted (09 §9.4). Empty: "None yet".

## 11. Tests
- `SummaryList.test.ts`: `<dl>` grouping and order; empty values (and 0 kept); help as a second description; caller wording; long text in full.
- Journeys, probe, axe, screenshots at 320 px: open, with SCR-06 and SCR-18.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
