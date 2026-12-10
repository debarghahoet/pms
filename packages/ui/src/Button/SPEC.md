# Button

## 1. Why it exists
- Needed by: CMP-01 (12 §3.1); the primitive under FormShell (09 §11.3 #5); "Buttons show an inline spinner while their action runs" (09 §3.7).
- Screens: SCR-01 and the shell set (every signed-in screen).
- Not covered by: React Aria's Button has no look, and its `isDisabled` takes the button out of the tab order, so the reason for disabling can't be reached (12 §3.0.2).

## 2. Anatomy
- Parts: container (`data-component="button"`, `data-variant`, `data-size`) · label cell · busy cell (the spinner Icon and, while pending, the visually hidden pending text). The two cells share one grid cell.
- Built on: React Aria `Button` (press, hover, focus-visible, the `data-*` states; not its `isPending`, see §12); Icon (`spinner`); LiveAnnouncer.
- DOM order = reading order: label, then busy cell; whichever is `aria-hidden` is skipped.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| root | min-block-size | --size-control-md (36); sm --size-control-sm (32); lg --size-control-lg (40); all three are --size-control-touch (44) below 600 px, in tokens.css |
| root | padding-block | --size-control-md-padding-block (7); sm 5, lg 9; 11 below 600 px |
| root | padding-inline | --space-4; quiet --space-3 |
| root | border | --size-border solid: secondary --color-border-strong, primary --color-accent, danger --color-danger-border, quiet transparent |
| root | border-radius, corner-shape | --radius-control, --corner-shape |
| root | background-color | secondary --color-bg-canvas, hover --color-bg-hover, pressed --color-bg-pressed; primary --color-accent, --color-accent-hover, --color-accent-pressed (the border follows); quiet transparent, then as secondary; danger --color-bg-canvas, hover and pressed --color-danger-bg (pressed border --color-danger-text) |
| root | color | --color-text; primary --color-on-accent; danger --color-danger-text |
| root | font | --text-control-family, --text-control, --text-control-lh, --text-control-tracking, --font-weight-medium |
| disabled | border, background, color | --color-bg-disabled, --color-text-disabled (quiet keeps a transparent fill) |
| focus-visible | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |
| spinner | size, colour, turn | Icon md (--size-icon-md), currentColor, --motion-spin |

Height equation (D92): line + 2 × padding + 2 × border = 20 + 14 + 2 = 36 (sm 32, lg 40); 20 + 22 + 2 = 44 below 600 px (control labels stay 14).

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| primary | the one main action of a view (11 §2.7) | md | DESIGN.md `button-primary` |
| secondary | every other action; the default | md | `button-secondary` |
| quiet | low-emphasis actions ("Discard draft", "Copy") | md; sm in rows | `button-quiet`; a transparent hairline keeps the height equation |
| danger | kill switch, end delegation, revoke (09 SCR-19) | md | `button-danger`: outlined, proposed (§12) |
| sm | inside table rows only | 32 | |
| md | the default | 36 | |
| lg | the single action on the sign-in and outcome pages (11 §5.1) | 40 | see §12 |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | the height equation | its label |
| hover | pointer | background (primary: background and border) | unchanged | — |
| pressed | pointer down, Enter, Space | background; danger also its border | unchanged | — |
| focus-visible | keyboard | an outward ring, 2 px at a 2 px offset | unchanged (outline) | its label |
| disabled (with reason) | `disabledReasonId` | disabled fill and text; presses ignored, an overlay trigger's included | unchanged | its label, unavailable, then the reason (`aria-describedby`) |
| pending | `isPending` | the label hides in place, the spinner shows and turns; presses ignored; the variant's colours stay | unchanged: one grid cell | the pending text, politely (§6) |
| long text | a long label | wraps, centred; never truncated | grows in block size only | — |
| loading, empty, error and 09 §3.7's other states | n/a: the page's | — | — | — |

## 6. Accessibility
- Role and accessible name: native `<button>`, named by its visible label; while pending, by `pendingLabel` (the label cell is `aria-hidden`). `children` is required, so there are no icon-only buttons (09 §10.4).
- Keyboard: Enter and Space press it (React Aria). A disabled button keeps its place in the tab order with `aria-disabled="true"` and no `disabled` attribute. On the element itself it stops pointer presses, clicks, Enter and Space, and the arrows on a menu trigger, before React's handlers see them. So neither its own handlers nor a DialogTrigger's or MenuTrigger's fire. Escape, Tab, focus and hover pass.
- Forms: a disabled button's click is cancelled, so it doesn't submit its form (tested). HTML's implicit submission (Enter in a field) clicks the form's default button, so a disabled default button blocks that too; this needs confirming in a browser. FormShell still guards its own submit.
- Focus: stays on the button while pending: it is never `disabled`, only `aria-disabled`.
- Live announcements: one voice. When pending starts the button calls `announce(pendingLabel)`, polite, through CMP-19, with focus or without. React Aria announces nothing (§12). The result ("Saved at 10:41") is the caller's to announce.
- Target size: 32 at least, 44 below 600 px (2.5.8 needs 24). Text spacing (1.4.12): only a minimum height, so the button grows.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Pending on and off | yes (the action) | LS-8, §11.12 one cell | Both cells always render in grid area 1 / 1 and the hidden one is `visibility: hidden`, so the wider sets the width. The lint forbids `display` and geometry in any `[aria-hidden]` rule |
| Hover, pressed, focus, disabled | no | colour only | The lint forbids geometry in state selectors; the ring is an outline |
| sm, md, lg, touch | no | tokens | Chosen at render or by the 600 px query, never by state |

## 8. Nesting
- Hosts rounded children? no. Is nested? no: it sits in content flow, spaced by its container, not inset as a concentric child. Relay? no. Ladder: n/a.

## 9. Motion
- What animates: the spinner turns (`[data-motion="spin"]` in motion.css: `pms-spin`, `--motion-spin`, linear, infinite). No transitions.
- Reduced motion: `--motion-spin` is 0 ms, so the open arc stands still, a static busy indicator (11 §11.12).

## 10. Copy
- The label names the action with 09 §9.2's verbs ("Release 9 ratings", never "OK"). The pending text says what is running ("Saving…", "Releasing…"). The reason for disabling is the caller's visible text, next to the button.

## 11. Tests
- `Button.test.ts`: a native button named by its label, `type="button"`, the ref; variants and sizes; click and Enter press it. Disabled: `aria-disabled` without `disabled`, described by the reason, focusable; pointer, click and Enter ignored; a DialogTrigger's dialog and a MenuTrigger's menu stay closed on click, Enter, Space and ArrowDown; Escape still closes a dialog around it; its form isn't submitted. Each has an enabled control that does open or submit. Pending: the same element and both cells, the label hidden in place, the name is the pending text, the spinner bound, presses ignored, focus kept, its form not submitted, and it presses again once idle. One voice: polite with focus and without, and nothing in React Aria's region. A disabled button presses again once enabled, on the same element, and clicks land on its label as a real pointer's would. Type errors for pending without its text and for disabling without a reason.
- `design/stylelint.test.ts`: the swap rule fires on `display: none` under `[aria-hidden]`.
- A library build keeps `@keyframes pms-spin` and its binding, which CSS Modules would have renamed (checked by hand, 5 Dec 2026).
- Journeys, probe, axe, the geometry check (§12.5) and screenshots: open, with SCR-01.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Answers 12 §3.0.2's question (WI-UX-01): React Aria's Button passes `aria-disabled` through to the DOM, and the button stays focusable (tested). But `aria-disabled` alone doesn't stop presses: DialogTrigger and MenuTrigger hand the button their handlers through React Aria's PressResponder context, which props can't remove, and a disabled button opened both. So the wrapper also stops the press events on the element (above).
- Decided (5 Dec 2026): pending is announced once, politely, through LiveAnnouncer, as CMP-01 and CMP-19 ask. React Aria's `isPending` would announce assertively in its own live region when the button has focus, and again when pending ends, so the wrapper doesn't use it. It does that prop's work itself: `aria-disabled`, `data-pending` (added through React Aria's public `render` prop, since React Aria writes its own `data-pending` last), focus kept, and presses stopped by the same guard as disabled. This differs from 11 §11.12, which names React Aria's `isPending`; what that section relies on is kept.
- Differs from 12:
  - lg is offered (decided 5 Dec 2026): D92 sets controls at 32, 36 and 40 (44 on phones), and 11 §5.1 gives SCR-01's single action 40. 12 says "lg not offered"; AG-01 corrects 12.
  - danger is outlined *(proposal)*: DESIGN.md had no entry and a filled danger button is 11 §17's "Later". `button-danger` uses only colour pairs DESIGN.md already checks. Queued for the build lead.
  - secondary's border is DESIGN.md's `--color-border-strong`; 12's token list names `--color-border-control`. DESIGN.md is authoritative (D96).
  - Deferred to their first consumers: the leading Icon and the reserved count ("Count labels reserve width", LS-8).
- There is no `isDisabled` and no bare `aria-disabled`: a disabled button always has a reason, and the types enforce it.
- The "Submit (Ctrl+Enter)" hint (09 §4.2) is visible text under the button, so it belongs to FormShell.
