# OutcomePage

## 1. Why it exists
- Needed by: CMP-71 (12 §3.4): 09 §4.1's sign-in outcome pages, "Page not found" (404 and every record at level `none`, UX-16), "You can't [action]" (403), the paused page (09 §3.10) and "We can't reach the PMS right now" (09 §9.5).
- Screens: SCR-01 and the shell set (every signed-in screen).
- Not covered by: Banner is for pages that still work. An outcome replaces the page.

## 2. Anatomy
- Parts: root (`data-component="outcome-page"`) · message (the `<h1>` title, then one paragraph of one or two sentences) · actions (one or two Buttons or Links), left out when there are none.
- Built on: native `<h1>` and `<p>`, inside AppShell's `<main>`.
- DOM order = reading order: title, sentences, actions.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| root | max-inline-size | --layout-measure (640) |
| root | gap (message to actions) | --space-6 |
| message | gap (title to sentences) | --space-2 |
| title | font | --text-page-title-family, --text-page-title, --text-page-title-weight, --text-page-title-lh, --text-page-title-tracking (24/32 medium; 20/28 below 600 px, in tokens.css) |
| sentences | font | the body style, inherited from the page |
| actions | gap | --space-2 |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| one | every outcome | the actions' own (Button md, or lg for the single sign-in action, 11 §5.1) | The variants 12 lists (sign-in, signing in, the §4.1 outcomes, signed out, 404, 403, unreachable) differ only in copy and actions, which the screens pass |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| default | render | — | grows with its text | the page's title, on the route change (11 §15.2) |
| long text | a long title or sentence | wraps (`overflow-wrap: anywhere` on the title) | grows in block size only | — |
| hover, focus, pressed, disabled, pending | n/a: its actions' | — | — | — |
| loading, empty, error | n/a: it is the outcome | — | — | — |

## 6. Accessibility
- Role and accessible name: an `<h1>` names the page, and the route sets the title "[Outcome] · PMS".
- Keyboard: its actions only. The `<h1>` has `tabindex="-1"`, so script can focus it after a route change or an in-place outcome without adding a tab stop.
- Live announcements: none of its own; the route change announces the title (CMP-19).
- Text spacing (1.4.12): no fixed sizes. Reflow at 320 px: the actions wrap.
- No cognitive test (3.3.8): sign-in happens at the identity provider.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| The outcome replaces a page | yes (an answer) | §11.4 rule 4: the route's single swap | It replaces `<main>`'s contents in one commit, like any route; nothing in flow follows `<main>` |

## 8. Nesting
- Hosts rounded children? no (its actions sit in flow). Is nested? no. Relay? no. Ladder: n/a.

## 9. Motion
- What animates: nothing. Reduced motion: nothing to reduce.

## 10. Copy
- Title and sentences are 09 §4.1's and §9.5's, passed by the screen: what happened, why if known, what to do. Never a code on its own or "Something went wrong" without a next step (09 §9.5). A 403 says what you can't do, never what the record holds (UX-16).

## 11. Tests
- `OutcomePage.test.ts`: one `<h1>` with the title, then the sentences as a paragraph, then the actions, in that order; no `<main>` of its own; the `<h1>` takes focus from script and has `tabindex="-1"`; no empty actions row; the measure and the page-title tokens, inside `@layer components`.
- Journeys, probe, axe and screenshots: open, with SCR-01 (AG-12).

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead (AG-10, wave 2).
- Differs from 12:
  - Built on a `<div>`, not "native `<main>`": AppShell owns `<main>`, and the same 404 shows inside the signed-in shell. A page then has exactly one `main` landmark in either shell.
  - The HR support contact is not a part yet: before sign-in nothing says what it is (09 Handback e, question 2), and the contact lives in each programme's guide blocks (CFG-051), which need a session. To settle with the build lead.
