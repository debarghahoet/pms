# RadioGroup

## 1. Why it exists
- Needed by: CMP-06 (12). First consumer: SCR-04's "Concern raised?" (No · Yes, with the revealed follow-up) and its carried items (Done · Keep open · Drop), Tech's monthly check-in.
- Not covered by: native radios can't take the kit's look or a reveal; React Aria's RadioGroup has no look.

## 2. Anatomy
- A wrapper (`data-component="radio-group"`) · the group (`role="radiogroup"`, `data-layout`): label, guidance, options, error · the revealed field, right after the group.
- `Radio`: the circle (a drawn dot when chosen) · its words · an optional description.
- Built on: React Aria `RadioGroup` and `Radio`; Field (CMP-20); LiveAnnouncer (CMP-19).
- DOM order = reading order: label, guidance, options, error, revealed field.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| option row | min-block-size | --size-control-md (36; 44 below 600 px): at least 2.5.8's 24 |
| option row | gap | --space-2 between circle and words; --space-4 between inline options |
| circle | size, radius | --size-radio (16), --radius-full |
| circle | border | --size-border solid --color-border-control; hover and chosen --color-accent; invalid --color-danger-text |
| circle | pressed | --color-bg-pressed |
| dot | fill | --color-accent (the circle's colour), drawn so forced colours keep it |
| focus-visible | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset, around the circle (DESIGN.md ring-chip-or-radio) |
| words, description | font, color | --text-ui*; description --color-text-muted |
| revealed field | gap above | --space-4 (a group's gap) |

## 4. Variants and sizes
| Variant | When to use | Notes |
|---|---|---|
| inline | short options on one line: No · Yes; Done · Keep open · Drop; Meets · Concern | the default; wraps |
| stacked | options with descriptions, one per line (SCR-22, SCR-30, SCR-38) | `layout="stacked"` |
| reveal | a named option shows one Field after the group (09 SCR-04; PM-09) | `reveal={{ when, label, field }}` |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | the UX-04 default chosen by the caller | rows of 36 (44 below 600 px) | radio group, its label; each radio, chosen or not |
| hover, pressed | pointer | circle border accent; pressed background | unchanged | — |
| focus-visible | keyboard | the ring around the circle | unchanged | the radio |
| chosen | click, arrows, Space | accent border and the dot | unchanged: the dot's space is always there | checked |
| revealed | the person chooses `when` | the field appears after the group; focus stays on the radio | grows by the field (LS-6) | "[label] added", politely, once |
| invalid | the caller's `errorMessage` | danger circles; Field's error | unchanged | the group's description |
| disabled, read-only | — | deferred (§12) | — | — |

## 6. Accessibility
- `role="radiogroup"` named by its label (React Aria), the grouping 09 §10.2 (1.3.1) asks of `fieldset`/`legend` (§12). Arrow keys move and choose; Tab leaves the group (09 §10.3).
- A radio with a description is named by its words alone and described by its description (tested): the label element wraps both.
- The revealed field: focus doesn't jump; LiveAnnouncer says "[label] added" when the person reveals it, not when it loads already revealed (tested both).
- Chosen isn't shown by colour alone: the dot.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Choosing | no | the dot's space is reserved | `visibility`, not `display` |
| Revealing | no | LS-6: the person's input | It appears in the choice's frame, after the group |
| A saved choice that reveals | yes | LS-1 | It comes with the page, so the field is there at first paint |

## 8. Nesting
- None. The circle's ring is ring-out, full radius.

## 9. Motion
- None.

## 10. Copy
- Option words are 09 §9.2's terms. Defaults follow UX-04 (Concern: No; Keep open; Meets), set by the caller.

## 11. Tests
- `RadioGroup.test.ts`: a radio group named by its label, the default chosen, inline; ArrowRight from "No" chooses "Yes" in a horizontal group, reveals the field and announces it; choosing "Yes" reveals the field after the group, reports the value, keeps focus on the radio and announces "[label] added", and "No" removes it; a value that already reveals shows the field with no announcement; stacked radios are described by their descriptions; the caller's error marks the group invalid; a type error for `isDisabled`.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 12: React Aria renders `role="radiogroup"` with `aria-labelledby`, not `fieldset`/`legend`; both are the grouping 1.3.1 asks for (ARIA16). The revealed field is outside the radiogroup, so the group holds only radios.
- Decided here: an option row is `--size-control-md` tall, so 44 on touch without a media query; the chosen dot is an SVG filled with the current colour, because forced-colours mode replaces background colours.
- For callers: the revealed field unmounts when another option is chosen, so an uncontrolled field loses its text on Yes → No → Yes. Keep its value in the form's state.
- The inline group is `aria-orientation="horizontal"`; stacked is vertical.
- Deferred: disabled (paused mode) and read-only (as text, "Concern raised: No").
