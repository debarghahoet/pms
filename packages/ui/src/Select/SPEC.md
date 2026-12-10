# Select

## 1. Why it exists
- Needed by: CMP-07 (12 §3.1). First consumer: the persona picker on SCR-01 on staging, "the persona list grouped by team" (08 §A4.1a, §A4.9).
- Screens: SCR-01 on staging; then the screens 12 lists (filters, reason categories, roles, weeks).
- Not covered by: a native `<select>` can't be styled to the tokens or show a tick, and its list differs per platform; React Aria's `Select` has no look.

## 2. Anatomy
- Parts: the field's root (`data-component="select"`) · Field's label and guidance · the trigger button (`data-size`: the value or placeholder, then a chevron) · Field's error · Popover (CMP-15) · the listbox · options (`SelectItem`: words, then a tick) · optional titled groups (`SelectSection`: a header, then its options).
- Built on: React Aria `Select`, `SelectValue`, `Button`, `ListBox`, `ListBoxItem`, `ListBoxSection`, `Header`, `Collection`; Field (CMP-20), Popover (CMP-15), Icon (`chevron`, `check`). React Aria also renders a hidden native `<select>` for forms and autofill.
- DOM order = reading order: label, guidance, trigger, error; the list is portalled, and React Aria keeps it tied to the trigger.
- `ref` is the trigger's, as TextField's is its input: code focuses the field through it. `id` names the trigger too, so ErrorSummary's links reach it.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| trigger | min-block-size, padding | --size-control-md (36; sm 32; 44 below 600 px); --size-control-md-padding-block × --space-3, and --space-2 beside the chevron (11 §13.4) |
| trigger | border, radius | --size-border solid --color-border-control; focus-visible --color-accent; invalid --color-danger-text; --radius-control, --corner-shape |
| trigger | background-color | --color-bg-canvas; hover --color-bg-hover; pressed and open --color-bg-pressed |
| trigger | font, color | --text-control*; --color-text; placeholder --color-text-muted |
| trigger | gap | --space-1-5, words to chevron (11 §13.4) |
| focus-visible | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |
| popover | min-inline-size | React Aria's `--trigger-width` |
| option | min-block-size, padding, border | the trigger's equation, with a transparent --size-border; --space-3, and --space-2 beside the tick |
| option | border-radius | max(--radius-2, --nest-r − --nest-inset) = 10 − 4 = 6 (DESIGN.md popover-menu-item) |
| option | background-color | hovered or focused --color-bg-hover; pressed --color-bg-pressed; selected --color-accent-subtle-bg |
| option | outline | --size-focus-ring solid --color-focus-ring, offset −--size-focus-ring (inside; §12) |
| tick | color | --color-accent (a selected mark, D91; DESIGN.md pair accent-selected, 3:1 or better) |
| header | font, color, padding | --text-caption*; --color-text-muted; --space-2 above, --space-1 below, --space-3 + --size-border inline (lines up with the options' words) |

Height equation (D92): 20 + 2 × 7 + 2 × 1 = 36 for the trigger and each option (sm 32); 20 + 2 × 11 + 2 × 1 = 44 below 600 px.

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| form | a choice inside a form; the one built | md | |
| filter | FilterBar | md | deferred to FilterBar (§12) |
| sm | inside table rows only | 32 | |
| sections | options in titled groups | — | `SelectSection` |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | the height equation; the field's width | its value (or placeholder), then its label |
| hover | pointer | --color-bg-hover | unchanged | — |
| pressed, open | press; React Aria keeps it pressed while open | --color-bg-pressed; the list opens in the Popover | unchanged; the list is an overlay | listbox, the focused option |
| focus-visible | keyboard | accent border and the outward ring | unchanged | its value and label |
| selected option | a choice | --color-accent-subtle-bg and the tick | unchanged: the tick's space is always reserved | selected |
| focused option | arrows, type-ahead, pointer | --color-bg-hover; with the keyboard, the ring inside | unchanged | the option |
| invalid | the caller's `errorMessage` | danger border; Field's error line | the trigger unchanged | its description: guidance, then error |
| empty, loading | no options yet | it can't open; the placeholder shows (say "Loading…" there) | unchanged | its placeholder and label |
| long text | a long value or option | wraps | grows in block size only | — |
| disabled | — | deferred (§12) | — | — |

## 6. Accessibility
- Role and accessible name: React Aria's listbox pattern (ARIA APG). The trigger is a `button` named by its value and its label (`aria-labelledby`, tested); the list is a `listbox`; groups are `role="group"`, named by their header.
- Keyboard: Enter, Space and the arrows open it; arrows move; type-ahead; Escape closes; focus returns to the trigger (tested).
- Description: guidance, then the error (Field).
- Selected: `aria-selected`, plus the tick, so not colour alone (1.4.1).
- Focus indication on options: a ring drawn inside (§12), as well as the background.
- Target size: 36 at least, 44 below 600 px, options too. Text spacing (1.4.12): minimum heights only.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Open, close | no | overlay (Popover, `--z-popover`) | Portalled and positioned; the trigger keeps its box |
| Choosing a value | no | the trigger fills the field's width | Its width never depends on the value; a longer value wraps, in the press's frame |
| Options load | yes | the trigger is the same box with no options | It shows the placeholder and can't open until they arrive, so nothing changes size |
| Selection inside the list | no | the tick's space is reserved | `visibility`, not `display` |

## 8. Nesting
- Hosts rounded children? no: the Popover does (10, inset 4). Is nested? yes: options are the Popover's concentric children, `max(var(--radius-2), calc(var(--nest-r) - var(--nest-inset)))` = 6 (DESIGN.md `popover-menu-item`). Relay? no. Ladder: n/a.

## 9. Motion
- The Popover's own (opacity and a 4 px rise, --motion-fast). The chevron doesn't turn: selects point down (11 §9.1).

## 10. Copy
- Option labels use 09 §9.2's vocabulary. The placeholder says what to choose ("Choose a persona"), or "Loading…" while the options load; it never replaces the label.

## 11. Tests
- `Select.test.ts`: a button named by value and label, md by default; the list opens in the Popover, grouped by titled sections, with every tick in place; choosing reports the id, shows the value, closes and returns focus; the chosen option is selected when it opens again; the keyboard opens it and Escape closes it, back on the trigger; with no options it can't open and keeps its placeholder; the caller's error is read after the guidance and marks the field invalid; `ref` and `id` are the trigger's, and focusing through the ref works; sm; a type error for `isDisabled`.
- `design/stylelint.test.ts`: `--trigger-width` is a known local property (set inline by React Aria).
- Journeys, probe, axe and screenshots: open, with SCR-01.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from DESIGN.md *(proposal, D92)*: an option's focus ring is drawn 2 px inside (offset −2, curve 6 − 2 = 4), as D92 (a) and 12 §3.0.4 recommend. DESIGN.md still says outward, but an outward ring reaches 4 px past the option and the Popover clips at 3 (its padding inside the hairline), so the ring would lose its outer pixel at the list's edges. DESIGN.md's pairs are unchanged; for the build lead to decide with D92.
- Differs from 12: the invalid border is `--color-danger-text`, as TextField's (`--color-danger-border` is 1.88:1). The tick is added for the selected option, so selection isn't shown by a 1.11:1 background alone (D92's own measure).
- Deferred to their first consumers: the `filter` variant (FilterBar), `isDisabled` (paused mode: whether a paused control is `disabled` or `aria-disabled` with the notice as its reason is decided with that mode), and multiple selection (none in 09).
