# PageHeader

## 1. Why it exists
- Needed by: CMP-28 (12). First consumers: SCR-04 and SCR-05, Tech's monthly check-in (AG-00's proof of concept); then every signed-in screen.
- Not covered by: a bare `<h1>` gives no back link, status slot, document title or focus target.

## 2. Anatomy
- `<header data-component="page-header">`: back Link (`variant="back"`) · title row (`h1`, page actions) · status and meta row (the screen's chips and badges, then one muted line) · stamp (DataStamp, reports).
- Built on: native `<header>` and `<h1>`; Link (CMP-02). The status slot and stamp take nodes from the screen, so this L2 card imports no L3 one (12).
- Optional `purpose` (ui-standards 5.8): one muted line under the title saying what the screen is for. Static copy, never data, so a skeleton page passes the same words and draws it from the first paint.
- DOM order = reading order: back, title, purpose, actions, status, meta, stamp.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| root, rows | gap | --space-2 (8) between lines and items; --space-4 (16) between the title and the actions |
| title | font | --text-page-title* |
| title focus-visible | outline | --size-focus-ring solid --color-focus-ring, offset --size-focus-ring-offset |
| meta line | font, color | --text-ui*; --color-text-muted |
| purpose line | font, color | --text-ui*; --color-text-muted |

## 4. Variants and sizes
12's variants are slot combinations, so there's no variant prop:
| Variant | Slots |
|---|---|
| task (an editor) | back · title (subject, programme, period) · status (DueBadge) |
| record | back · title · status (StatusChip) · meta (date, author, "on behalf of") |
| report | title · meta (the filters' summary) · stamp |
| admin | title · actions |

Its controls are md; the back link is 44 px tall on touch (Link).

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | the page's main response | — | its content's | heading level 1 |
| long text | a long title or meta | wraps; the actions move under the title | grows in block size | — |
| focused from code | a dismissed banner (11 §15.2) | the kit's ring | unchanged | the heading |

## 6. Accessibility
- One `h1` per page (tested). It has `tabIndex={-1}`, so code can focus it and Tab never stops on it.
- The document title reads "[Page] · PMS" (09 §10.2, 2.4.2), set on render from `title`, or from `documentTitle` when it should be shorter (tested).
- The back link is a real link to the parent page (09 W-03); no breadcrumbs.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| First paint | no | LS-1 | Its data comes with the page's main response; the skeleton reserves the title's line |

## 8. Nesting
- None.

## 9. Motion
- None.

## 10. Copy
- "Say who and when" (09 §9.1). The kit holds no words; " · PMS" is the document title's suffix.

## 11. Tests
- `PageHeader.test.ts`: the purpose line sits right under the `h1` in muted `--text-ui` and is left out when not given; one `h1` in the header, focusable from code, and the document title; the order back, title, actions, status, meta, stamp, and a `documentTitle`; rows with nothing in them aren't rendered.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Decided here: the document title is set from PageHeader, in an effect, because nothing else set it and `index.html` has a static title that a hoisted React `<title>` wouldn't replace. If the router takes this over, drop the effect. Until then, a page without a PageHeader (SCR-01, the outcome pages, a loading route) keeps the previous page's title: a question for AG-00.
- 12's variants are documented as slot combinations (§4), not a prop: they differ only in what the screen puts in the slots.
