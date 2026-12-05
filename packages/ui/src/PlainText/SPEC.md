# PlainText

## 1. Why it exists
- Needed by: CMP-52 (12), the renderer UX-10 implies. First consumers: SCR-05's pointers and concern line; SCR-04's last check-in in the side panel.
- Not covered by: nothing else turns stored text into DOM. One component carries the security rule (text nodes only, never `innerHTML`) and UX-10's parsing rules for every record screen.

## 2. Anatomy
- The root (`data-component="plain-text"`, `data-variant`) · paragraphs (`p`, single line breaks kept as `br`) · bullet lists (`ul`, `li`) · `https://` URLs as Links (CMP-02) · or the empty words.
- Built on: native `div`, `p`, `ul`, `li`, `br`; Link (inline variant). `parsePlainText` is exported for callers that count lines or items.
- DOM order = the text's order.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| root | font | record: --text-body* (16/24); compact: --text-ui* (14/20) |
| root | colour | --color-text |
| root | gap | --space-2 between paragraphs and lists (12) |
| list | padding-inline-start | --space-5, for the disc |
| links | colour | Link's: --color-text-link, underlined (inline) |
| empty | colour | --color-text-muted |

## 4. Variants and sizes
| Variant | When to use | Notes |
|---|---|---|
| record | record screens (SCR-05, SCR-07, SCR-25) | default |
| compact | in tables and evidence panels | UI text |
| print | — | deferred to CMP-70 (PrintLayout); a link's text is already its URL, so 09 §10.5's "URL after the link" adds nothing here |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| text | the record's data | blocks in the text's order | its text | real paragraphs, lists and links |
| long text | — | wraps; a long URL breaks anywhere (`overflow-wrap: anywhere`) | grows down, never sideways | — |
| empty | blank text | "Not answered" *(12's proposal)* or the caller's words, muted | one line | the words |

## 6. Accessibility
- Real lists and links (1.3.1), so a screen reader counts items and lists links.
- Links open in the same tab *(12's proposal)* and send no referrer (`referrerpolicy="no-referrer"`; 08 §7.1 sets `Referrer-Policy: no-referrer` anyway). Only `https://` is linked: never `http:`, `javascript:` or anything else.
- A link's text is its URL, which names its destination.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Text arrives | with the data | LS-1 | it renders with the record, in one swap |

## 8. Nesting
- None.

## 9. Motion
- None.

## 10. Copy
- UX-10: no formatting but paragraphs, "- " or "• " bullets and `https://` links; no HTML; no pasted styles. Lines are trimmed. A blank line parts paragraphs. Bullets in a row make one list. A URL stops before trailing punctuation and before a closing bracket it didn't open.

## 11. Tests
- `PlainText.test.ts`: paragraphs at blank lines with single breaks kept, "- " and "• " lines as one list, CRLF and blank lines with spaces; markup stays text (no `b` or `img`); `https://` links with no target and no referrer, trailing punctuation and unopened brackets left out, `http:` and `javascript:` not linked; links inside list items; "Not answered" and the caller's empty words; compact; `parsePlainText`'s blocks, and "-no space" and an en dash are not bullets.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Differs from 12: no `rel="noreferrer"`. Link takes no `rel`, so the anchor's `referrerpolicy` does the same for a same-tab link. The `print` variant waits for CMP-70.
- Decided here: single line breaks inside a paragraph are kept (people type short lines on purpose); indentation is not.
