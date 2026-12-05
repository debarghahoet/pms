# LiveAnnouncer

## 1. Why it exists
- Needed by: CMP-19 (12 §3.1); 09 §10.2 (WCAG 4.1.3 status messages) and §10.4's announcements.
- Screens: SCR-01 and the shell set.
- Not covered by: without one shared pair of regions, every component makes its own and they talk over each other.

## 2. Anatomy
- Parts: `announce(message, politeness)`; `<LiveAnnouncer />` to mount the regions with the shell; one visually hidden `<div data-component="live-announcer">` holding two `role="log"` regions, `aria-live="polite"` and `aria-live="assertive"`, `aria-relevant="additions"`.
- Built on: native live regions. **Deviation from CMP-19:** it names React Aria's `announce()`, but react-aria 3.54.0 (under react-aria-components 1.23.0) ships it only under `react-aria/private/live-announcer`, which is not public API. This is the same pattern in a few lines, with CMP-19's de-duplication, which React Aria's does not do.
- DOM order = reading order: n/a, not visible.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| — | none (CMP-19) | the hidden box is React Aria's VisuallyHidden geometry, inline, because the nodes live outside React |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| polite | autosave, "Copied", counts near a limit, upload progress, export downloaded, result counts | n/a | the default |
| assertive | none in v1 | n/a | the paused banner and session warning use `role="alert"` on their own element (09 §10.4) |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| not mounted | before the shell | — | none | — |
| mounted | `<LiveAnnouncer />` or the first `announce` | two empty regions | 1 × 1, clipped, out of flow | — |
| speaking | `announce(text)` | a new node with the text; on-demand regions wait 100 ms first | unchanged | the text |
| repeated within 1 s | same text, same politeness | nothing | unchanged | not again |
| cleared | 7 s later | the node is removed | unchanged | — |
| hover, focus-visible, pressed, disabled, pending, loading, empty, error | n/a | — | — | — |

## 6. Accessibility
- Role and accessible name: `log` regions with explicit `aria-live`.
- Keyboard and focus: never moves focus (tested).
- Live announcements: polite by default; repeated words after a second are a new node, so they are spoken again.
- Under a modal: an open React Aria modal (Dialog, SessionDialog) makes everything outside it inert, which would silence these regions. The root carries `data-live-announcer="true"`, the mark React Aria keeps visible, so a pending button in a dialog and SessionDialog are still heard (tested, with the root made before and during the dialog).
- Target size, text spacing: n/a.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Any message | yes | out of flow | The root is `position: absolute` and clipped to 1 × 1 |

## 8. Nesting
- n/a.

## 9. Motion
- None.

## 10. Copy
- Short sentences from 09 §10.4, written by the caller.

## 11. Tests
- `LiveAnnouncer.test.ts`: both regions and their hidden box; speaking and clearing; on-demand creation with the first-message wait; de-duplication within a second and repeat after; politeness kept apart; empty ignored; focus never moves; not hidden by an open modal, whether made before it or during it (both fail without the mark).
- Screen-reader smoke test (WI-UX-17): open.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Needs: the app shell to render `<LiveAnnouncer />` once (not this lane's file); until then the first message waits 100 ms.
