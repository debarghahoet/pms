# Dialog

## 1. Why it exists
- Needed by: CMP-16 (12). First consumers: SessionDialog (CMP-56) on SCR-01 and every signed-in screen; then every UX-19 confirm, the short reason dialogs, and the 409 conflict (09 §9.5).
- Screens: SCR-01; the shell set (12 §3.1).
- Not covered by: React Aria's `Dialog` and `Modal` have no look. The kit builds on React Aria Components (D80), so the dialog shares their focus scopes, inert page and overlay stacking with the kit's popovers, rather than the native `<dialog>`.

## 2. Anatomy
- Parts: the scrim (`ModalOverlay`) · the modal box · the surface (`data-component="dialog"`, `data-variant`) · the title (`h2`) · the description · optional content (fields) · the actions row.
- Built on: React Aria `ModalOverlay`, `Modal`, `Dialog`, `Heading`; `DialogTrigger` is re-exported for openers. Button (CMP-01) for the actions; Field (CMP-20) controls in the form variant.
- DOM order = reading order: title, description, content, actions. The actions are the caller's Buttons: the least destructive first, then the action named as a verb (09 §11.3).

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| scrim | background-color | --color-scrim (ink at 40%) |
| scrim | z-index | --z-dialog (30; a popover opened inside stacks above at --z-popover 40) |
| scrim | padding | --layout-gutter (32; 24 below 1024 px; 16 below 600 px), so the dialog never touches the viewport's edge |
| modal | max-inline-size | --layout-measure (640) *(proposal, 12)* |
| surface | padding, gap | --space-6 (24); --space-4 (16) between blocks (DESIGN.md ladder: 6 < 16 < 24) |
| surface | border-radius | --radius-dialog (16), --corner-shape |
| surface | background-color, color | --color-bg-canvas; --color-text |
| surface | box-shadow | --shadow-3 |
| surface | outline | --size-border solid transparent (drawn only in forced colours; §12) |
| surface | font | --text-ui* (14/20) |
| surface focus-visible | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |
| title | font | --text-section-title* (18/28, 500) |
| actions | gap | --space-2 (8) |

## 4. Variants and sizes
| Variant | When to use | Role | Notes |
|---|---|---|---|
| confirm | every UX-19 action: release, publish, approve a grant, export, break-glass… (12) | alertdialog | the title asks the question; the description names what can't be undone |
| form | a short reason or choice before an action: Waive, Reopen, Return for edit… (12) | dialog | fields after the description; focus on the first field |
| conflict | a 409 "This draft was saved from another tab…" (09 §9.5) | alertdialog | both choices are named |

Width comes from the content, up to 640; its Buttons and fields are md (12 §3.0.1). There are no sizes.

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| closed | — | nothing rendered | — | — |
| opening | the opener, or `isOpen` | the scrim fades in, the dialog scales from 0.98 | an overlay: the page keeps its box | its role, title and description |
| open | — | focus inside, trapped; the page is inert | the content's size, up to 640 wide; taller than the viewport scrolls inside the scrim | — |
| action running | the caller's Button `isPending` (LS-8) | the Button's own pending state; pass `isKeyboardDismissDisabled` so Escape waits | unchanged (LS-8) | the Button's polite announcement, which the modal leaves audible (LiveAnnouncer) |
| closing | Escape, a `slot="close"` Button, or the owner | fades out at --motion-fast | — | focus returns to the opener |
| long text | a long title or description | wraps | grows in block size | — |

## 6. Accessibility
- Role and accessible name: `alertdialog` (confirm, conflict) or `dialog` (form), named by its `h2` (`aria-labelledby`) and described by its description (`aria-describedby`, set explicitly so a form dialog is described too). Tested.
- Focus: React Aria moves focus in, traps it and returns it to the opener (09 §10.3; tested). The caller puts `autoFocus` on the least destructive Button of an alert dialog *(proposal, 12)*, or on the first field of a form; without one, the dialog itself takes focus and shows the kit's ring (SCR-18's approve, where 09 asks only that focus is managed).
- Keyboard: Escape cancels (tested), unless `isKeyboardDismissDisabled`. Tab cycles inside.
- The rest of the page: React Aria makes it inert while the dialog is open; the kit's live regions stay audible (LiveAnnouncer marks itself `data-live-announcer`; tested here and in LiveAnnouncer).
- No close button: it closes by a named Button or Escape (11 §9.1; 09 §10.3). No "OK" (09 §11.3).
- Reflow (1.4.10): at 320 px it keeps the gutter, its words wrap, and its Buttons wrap onto a second line rather than shrink.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Open, close | no | overlay (`--z-dialog`) | Portalled; the page keeps its layout |
| Scroll lock | no | LS-7 | React Aria sets `overflow: hidden` on the root with `scrollbar-gutter: stable` while open, and the page has no native scrollbar to lose (the root hides it, `scrollbar-width: none`; the kit's PageScrollbar draws the thumb, LS-7), so the width never changes |
| Action running | yes | LS-8 (Button) | The Button keeps its box; the dialog doesn't change size |

## 8. Nesting
- Hosts rounded children? yes: mode own (nesting pair `dialog-inset-panel`). Radius 16, inset 0 + 24 = 24 ≥ 16, so Buttons, fields and inset panels keep their own radii (12 §3.0.4). It declares no `--nest-r`. Is nested? no. Relay? no. Ladder: 6 < 16 < 24 (DESIGN.md `ladder.dialog`).

## 9. Motion
- Open: opacity and `scale(0.98 → 1)` at --motion-base with --motion-ease; the scrim's opacity at --motion-slow (11 §7.4, §15.3). Close: both at --motion-fast with --motion-ease-exit. React Aria's `data-entering` and `data-exiting` drive them. Reduced motion sets the durations to 0 through the tokens.

## 10. Copy
- The title asks the question ("Release 9 ratings?"); the description names the consequence and what can't be undone (09 §10.2, 3.3.4); the Buttons name the action ("Release 9 ratings", "Cancel"), never "OK" (09 §11.3). The kit holds no copy: the caller passes every string.

## 11. Tests
- `Dialog.test.ts`: closed until its trigger opens it; a confirm is an alert dialog named by its question, described by its consequence, with an `h2`; focus lands on the least destructive Button, the page is inert, and there's no close button; Escape and the close slot cancel, and focus returns to the opener; `isKeyboardDismissDisabled` keeps it open; a Button's pending text reaches the live region the modal leaves audible; a form is a dialog with its fields after the description and focus on the first; a conflict is an alert dialog; controlled, Escape asks the owner to close it.
- happy-dom's `document` isn't an instance of its window's `Document`, so React Aria's `isFocusWithin` is always false there, and `useDialog` takes focus back from an `autoFocus` Button. A browser's passes that check; the shared test helper `src/testing/documentInstanceof.ts` makes happy-dom's pass it too, and the tests open the dialog by Enter, as a keyboard user does.
- Journeys, probe, axe and screenshots: open, with SCR-01 and the e2e suite.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 11 §7.1: its border table lists dialogs among the hairlines, but DESIGN.md's `dialog` and 12's nesting table (0 + 24) give it none. Built to DESIGN.md: no border. Instead, a transparent 1 px outline, which takes no space and which forced-colours mode draws, keeps the dialog's edge there, where the shadow is removed (11 §7.1's sticky-bar note, §18.2). Check with Windows contrast themes in the accessibility pass.
- Differs from 12: none. The width up to `--layout-measure` stays 12's *(proposal)*.
- Watch: on a phone, the on-screen keyboard can cover a field in a form dialog. The scrim scrolls, and the browser scrolls the focused field into view; not verified on a device (11 §18.2).
- Not in the kit: what the actions do, their pending state (Button's), and the copy. `DialogTrigger` is React Aria's, re-exported.
