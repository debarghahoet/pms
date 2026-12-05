# SessionDialog

## 1. Why it exists
- Needed by: CMP-56 (12), from WI-LL-21's "step-up tab, errors" (08 Handback f). First consumer: AppShell and SCR-01 (08 §A4.9: "SessionDialog for the session warning").
- Screens: SCR-01; every signed-in screen (shell set).
- Not covered by: Dialog gives the modal; this card fixes the session's words, the focus rule, the reserved line and closing popovers, so every screen's session dialog is the same.

## 2. Anatomy
- Parts: Dialog (CMP-16, an alert dialog) · title · description · one reserved line (the idle countdown, or the second tab's status) · actions.
- Built on: Dialog, Button, Icon (`error`), LiveAnnouncer (`announce`), Popover's `closeOpenPopovers`.
- DOM order = reading order: title, description, line, actions (least destructive first, 09 §11.3).

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| everything else | — | Dialog's |
| line | min-block-size | `1lh` (LS-3: one line, kept in every state) |
| countdown | font-variant-numeric | --font-numeric (tabular, so the line keeps its width each second) |
| waiting | color | --color-text-muted |
| failed | color, gap | --color-danger-text; --space-1-5 between the error shape (20, beside 14/20 text) and the words (11 §13.4) |

## 4. Variants and sizes
| Variant | When | Title | Actions (focus on the last) | Escape |
|---|---|---|---|---|
| idle-warning | 2 minutes before the idle limit (09 §4.1) | "Stay signed in?" *(proposal)* | Stay signed in | does nothing |
| absolute-warning | 10 minutes before the 8-hour limit | "Sign in again now?" *(proposal)* | Not now *(proposal)* · Sign in again now | Not now |
| ended | after a 401 (UX-12) | "Session ended" *(proposal, 09 §9.5's name for it)* | Copy text · Sign in again | does nothing |
| step-up | before an action in 06 §4.7 | "Confirm it's you" (09 §4.1) | Cancel · the caller's `continueLabel` | Cancel |
| account | the second tab signed in as someone else (AZ-10) | "Signed in as someone else" (09 §4.1) | Try a different account · Reload page *(proposal)* | does nothing |

Descriptions: idle, 09 §3.8's sentence; ended, 09 §9.5's; step-up, the caller's `reason` (09 §4.1 gives one per action); absolute and account *(proposal)*: "You'll be signed out in 10 minutes because you've been signed in for almost 8 hours." and "The new tab signed in to a different account. The text you hadn't saved on this page was discarded." No sizes: Dialog's.

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| open | the shell's timer or signal | Dialog opens; open popovers close first | Dialog's | alert dialog: title, then description |
| countdown | the shell's `secondsLeft`, each second | "Time left: m:ss" | unchanged: tabular numerals on a reserved line | not announced (it isn't a live region) |
| waiting | `status="waiting"`: the second tab is open | "Waiting for the new tab…" *(proposal)* on the reserved line | unchanged | once, politely |
| failed | `status="failed"`: it closed without signing in | "Sign-in didn't finish. Try again." (12) with the error shape | unchanged | once, politely |
| done | the shell closes it | Dialog closes; focus returns to where it was, or to the trigger of a popover it closed | — | — |

## 6. Accessibility
- An alert dialog, named by its title and described by its description (tested). Focus goes to the action that keeps the person working: "Stay signed in" (09 §10.4), and each variant's primary *(proposal)*; none of them loses data.
- 2.2.1: the idle warning comes 2 minutes ahead (at least 20 seconds), and "Stay signed in" extends without limit (09 §10.2). The countdown is text, not a live region: read out every second it would drown the dialog (09 SCR-22's countdown rule). The dialog's own opening is the alert, which SCR-01's "uses a live region" asks for *(interpretation)*.
- The reserved line isn't live either; each status change is announced once through LiveAnnouncer, which stays audible under the modal (tested).
- Escape: Cancel or Not now where the variant has one; otherwise the dialog waits for a choice.
- The failure isn't colour alone: words and the error shape.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Open, close | no | overlay (LS-4) | Dialog's |
| Countdown ticks | yes | LS-3, reserved slot | One line, tabular numerals |
| Waiting, failed | yes | LS-3, reserved slot | The line is always there, empty until it has a status, so the buttons never move |

## 8. Nesting
- Dialog's (16, inset 24, mode own). Nothing of its own.

## 9. Motion
- Dialog's. Nothing of its own.

## 10. Copy
- Every word is the kit's except `reason` and `continueLabel`: the identity provider's name stays out of the kit, and 09 §4.1 words each action's reason. Never "OK".

## 11. Tests
- `SessionDialog.test.ts`: the idle warning is an alert dialog named and described by 09's words, focus on "Stay signed in", which calls the shell; the countdown is shown as m:ss on a line that isn't live, and Escape doesn't dismiss; an open Select's list closes as the dialog opens, focus moves to "Stay signed in", and comes back to the Select's trigger when the dialog closes; ended offers Copy text, then Sign in again (focused), and Escape doesn't dismiss; waiting and failed use the same reserved line and are each announced once; step-up takes the caller's reason and provider label, and Escape cancels; the absolute warning's Not now, and the account variant's actions; a type error without `continueLabel`.
- Imports the shared happy-dom helper `src/testing/documentInstanceof.ts` (see Dialog SPEC §11).

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Not in the kit (the shell's, 12 CMP-56 and 09 §4.1): the idle and absolute timers and `secondsLeft`; the keep-alive request; opening the second tab and its BroadcastChannel signal, which carries no data (AZ-51); when to set `waiting`, `failed` or close; the forced save each open form registers; copying the text; discarding it and reloading on another account.
- Differs from 12: the ended description is 09 §9.5's and SCR-01's ("Your session ended, so we couldn't save your last change…"), not 12's paraphrase. 12's "a live countdown" is a countdown that isn't a live region (§6).
- Proposals for the design reviewer: the titles of idle-warning, absolute-warning and ended; absolute-warning's description and "Not now"; account's description and "Reload page"; "Waiting for the new tab…"; focus on each primary except the idle one, which 09 sets.
