# StatusChoice

## 1. Why it exists
- Needed by: the manager's KPI rating (pilot, owner's rule 21 Dec: a choice between states is a row of colour-coded status chips, never radio buttons).
- Not covered by: `RadioGroup` (a setting or a plain choice, with a circle); `SegmentedControl` (how the same data is shown).

## 2. Anatomy
- A wrapper (`data-component="status-choice"`, a size container) · the group (`role="radiogroup"`): label, guidance, the chips, error.
- Each chip is a radio: its glyph (the family's, or the option's own) and its word. The native input is visually hidden.
- Built on: React Aria `RadioGroup` and `Radio`; Field (CMP-20); `StatusChip`'s family glyphs.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| chip | block size | --size-control-sm (32; 44 below 600 px) |
| chip | padding, gap | --space-2 before the glyph (--space-1 below 600 px); the end padding lives in the word, so its fade covers empty room |
| chip | radius, border | --radius-chip, --size-border |
| group | gap | --space-2 |
| word | font | --text-chip* ; fade --space-2 (--space-1 below 600 px) |
| family | ink, tint | the family's `-text` and `-bg` colours; strong: --color-success-solid with --color-on-accent |
| focus-visible | outline | --size-focus-ring solid --color-focus-ring |

## 4. Variants and sizes
- One. A chip's family comes from the SPA's `stateTone` map; `strong` is the solid shade; `glyph` is a shape of its own (Beyond expectations' star).

## 5. State matrix
| State | What changes | Box size |
|---|---|---|
| default | outline, glyph in the family's ink | unchanged |
| chosen | the family's tint, an ink edge (border plus a 1 px inset ring); strong: solid fill, white words; forced colours: the system highlight | unchanged |
| invalid, nothing chosen | danger-coloured border | unchanged |
| focus-visible | the ring | unchanged |

## 6. Layout
- Four across when the container is at least 668 px (four chips of 160 and three gaps of 8: 'Beyond expectations' is 118 px at 12 px, plus 42 of padding, border, glyph and gap); two by two below. The KPI rating form opens its drawer at `lg` (680 px of content) so a desktop shows a row; a phone shows two by two.
- A word that still does not fit fades out at the chip's edge (ui-standards 1.7); it is whole to a screen reader.

## 7. Accessibility
- `role="radiogroup"` named by its label; arrows move and choose, Tab leaves. Colour is never the only signal: every chip has its glyph and its word, and a chosen chip is filled where an unchosen one is outlined (forced colours: the system highlight).

## 8. Nesting
- None.

## 9. Motion
- None.

## 10. Copy
- Option words come from the area's copy.

## 11. Tests
- `StatusChoice.test.ts`: the group and its chips, one press picks, arrows move and choose, every chip keeps one box when one is chosen, the error; and the stylesheet's rules (four across only from 664 px, a fade not a cut, the forced-colours highlight).

## 12. Inventory record
- Status: built (pilot branch). Owner role Build lead.
- Deferred: disabled, and read-only as text.
