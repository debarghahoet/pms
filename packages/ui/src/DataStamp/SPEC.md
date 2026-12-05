# DataStamp

## 1. Why it exists
- Needed by: CMP-29 (12 §3.2); UX-31 ("Every report shows 'Data as of: …'"), RT-09 (a precomputed summary's build time), 09 SCR-16 (the stale wording).
- Screens: SCR-03, SCR-06, SCR-07, SCR-12, SCR-15, SCR-16, SCR-21, SCR-27, SCR-28, SCR-31, SCR-33, SCR-37, SCR-39.
- Not covered by: extracted from DataTable's stamp (09 §11.3 #11) because reports without a table need it too.

## 2. Anatomy
- Parts: `<p data-component="data-stamp">`: the lead ("Data as of:"), then per part a label and a `<time dateTime>`, joined by " · "; optional stale sentence last.
- Built on: native `<p>` and `<time>`.
- DOM order = reading order: yes.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| root | type | --text-caption (+ -lh, -weight, -tracking) |
| root | color | --color-text-muted |
| time | numerals | --font-numeric (tabular) |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| report | UX-31: HR-system sync, last KPI import (Marketing only), loaded | n/a | the default lead "Data as of:" |
| summary | RT-09: a summary's build time | n/a | the same component with the caller's `lead` and label; no separate prop |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | page data | — | one caption line; wraps between parts below 600 px | the sentence as written |
| stale | the last sync failed | " · Showing results from Wed 3 Feb" appended, in words; `data-stale` | one more phrase, with the page's data | the same sentence |
| hover, focus-visible, pressed, disabled, pending, selected | n/a: not interactive | — | — | — |
| loading | n/a: renders with the page's data (LS-1) | — | — | — |
| empty, error and 09 §3.7's others | n/a | — | — | — |

## 6. Accessibility
- Role and accessible name: a paragraph; times are machine-readable and written out with "IST" (09 §9.4).
- Keyboard and focus: n/a. Live announcements: none.
- Target size: n/a. Text spacing (1.4.12): no fixed size; a time never breaks inside itself.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| First render, stale | with the page | LS-1 same commit | The stamp and its state come with the page's main response |

## 8. Nesting
- Hosts rounded children? no. Is nested? in PageHeader or above a DataTable. Relay? no. Ladder: its parent's.

## 9. Motion
- None.

## 10. Copy
- UX-31's wording, with the HR product's name replaced by the caller's label ("HR-system sync"). Times come from the shared formatters (09 §9.4).

## 11. Tests
- `DataStamp.test.ts`: UX-31's line as one paragraph; `<time dateTime>` per part; the stale sentence; a summary's own wording.
- Journeys, probe, axe: open, with the report screens.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Note: UX-31 names an HR product that D10 removed; the label is the caller's, so the copy can follow 09 once it is reworded.
