# ErrorSummary

## 1. Why it exists
- Needed by: CMP-21 (12), extracted from FormShell (09 §11.3 #5). First consumers: SCR-04's failed submit inside FormShell; forms that don't autosave (SCR-10, SCR-14, SCR-17, SCR-20) use it on its own.
- Not covered by: React Aria has no error summary. 09 §10.2 meets 3.3.1 and 3.3.3 with a summary at the top that links to each field, beside the fields' own messages.

## 2. Anatomy
- A group (`role="group"`, named by its heading, `tabIndex={-1}`, `data-component="error-summary"`) · the heading: the error shape and "There's a problem" · a list of standalone Links, one per message, each to `#` its field's id.
- Built on: a native `div`, `h2`, `ul`; Link (CMP-02); Icon (CMP-18).
- DOM order = reading order: heading, then the messages in the form's field order (the caller passes them in that order).

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| group | padding, gap | --space-3; --space-2 between heading and list |
| group | border, background, text | --size-border solid --color-danger-border; --color-danger-bg; --color-danger-text |
| group | radius | --radius-8 (DESIGN.md rounded.8: inline alerts; 11 §6.1) |
| group | focus-visible | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |
| heading | font | --text-label* (14/20, medium) |
| heading | icon gap | --space-1-5; the 20 px shape beside 14/20 text needs no offset |
| links | colour, size | Link's own: --color-text-link (pair link-danger-bg, 4.5:1 checked), 24 px tall, 44 on touch |

## 4. Variants and sizes
| Variant | When to use | Notes |
|---|---|---|
| one | after a failed submit, at the top of the form | no size of its own |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| hidden | no errors | renders nothing | none | — |
| shown | a failed submit (client validation) | inserted at the top of the form in the press's task (SP-7) | grows with its messages | group "There's a problem", read on focus |
| link pressed | click, Enter, tap | focus moves to the field's control; its Field scrolls into view, label first | unchanged | the field |

## 6. Accessibility
- After a failed submit the caller focuses the group through `ref` (09 §11.3 #5); FormShell does. The group is named by its heading.
- Each link moves focus to its field (3.3.1): a control by its id, a group's chosen radio or its first. The Field's wrapper scrolls into view, label first; the page's `scroll-padding` keeps it clear of the sticky header and the action bar (11 §15.5).
- The links' default is prevented, so no hash is added to the history and the app's router never navigates (tested with a RouterProvider).
- Not colour alone: the error shape and the heading's words.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Shown after a failed submit | no | SP-7, LS-9 | inserted in the press's own task (11 §11.10) |
| Server errors | yes | — | never inserted: a dialog or the notice bar (11 §11.10's table) |

## 8. Nesting
- Radius 8, inset 1 + 12 = 13 ≥ 8: the links keep their own 2 px (own).

## 9. Motion
- None.

## 10. Copy
- Heading "There's a problem" *(proposal, 12)*. Each message is the same text as its field's message (09 §9.5), passed by the caller.

## 11. Tests
- `ErrorSummary.test.ts`: renders nothing with no errors; a group named by its heading, focusable from code, with the error shape and one standalone link per message, two for a field with two messages; a link focuses the field, scrolls its Field into view and never calls the router; a radio group's link focuses its first radio.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 12: radius 8, not `--radius-card`. DESIGN.md's `rounded.8` is for inline alerts, and 11 §6.1 names the error summary; 12's card says card radius (to reconcile in 12).
- Decided here: the links are standalone Links (on their own, 24 px, 44 on touch, D92), not underlined inline links; their default is prevented and they move focus by `onPress`.
