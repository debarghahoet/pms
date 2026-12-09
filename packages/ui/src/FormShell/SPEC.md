# FormShell

## 1. Why it exists
- Needed by: CMP-38 (12; 09 §11.3 #5). First consumer: SCR-04, the check-in editor (`draft`); later SCR-11, SCR-13 and SCR-25 (`submit-only`), SCR-23, SCR-24, SCR-32, SCR-36.
- Not covered by: React Aria's `Form` only passes server errors to fields. The kit's rules for submitting (SP-7), autosave (UX-11), leaving and "Copy text" (UX-33) need one owner, or each form screen would time and word them its own way.

## 2. Anatomy
- `<form noValidate>` (`data-component="form-shell"`, `data-variant`): the "Visible to" slot (CMP-36, UX-01) · ErrorSummary (CMP-21) · the fields, one child per group · ActionBar (CMP-22): the save status line (`draft` only), the primary submit Button, the caller's secondary actions, the hint, the far-end action.
- Not rendered here: the leave-page guard is the browser's own prompt; the paused notice, the conflict dialog and SessionDialog are the page's, wired through `blockedReasonId` and the handle (`save`, `discard`, `text`, `copyText`).
- Built on: native `form`; ErrorSummary, ActionBar, Button (CMP-01). The write calls are the caller's (React Query in the app; the kit depends on React and React Aria only).
- DOM order = reading order: "Visible to", the summary, the fields, the actions.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| form | gap | --space-6 between field groups (12) |
| form | max-inline-size | --layout-measure *(12's proposal: forms read best at the reading measure)* |
| parts | — | their own: ErrorSummary, ActionBar, Button, the fields |

## 4. Variants and sizes
| Variant | When to use | Notes |
|---|---|---|
| draft | forms that keep a draft (SCR-04, SCR-23, SCR-24, SCR-32, SCR-36) | `draft` and `onSave`; the status line shows |
| submit-only | one audited write per action (SCR-11, SCR-13's hot-fix reason, SCR-25's 1:1 record) | no saves, no status line; the API client makes the `Idempotency-Key` per action (08 §7.1) |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| pristine | mount | the draft it mounts with counts as saved; status "" | the status line is reserved | — |
| dirty | the caller's `draft` changes (by its JSON) | a save is due in 10 s | unchanged | — |
| saving | 10 s after the first change since the last save began; or at once on leaving, `save()` | "Saving…" | unchanged (LS-3) | politely, the status region |
| saved | `onSave` resolves | "Saved 10:42 IST" (the caller's time) | unchanged | politely |
| save failed | `onSave` rejects | "Not saved: retrying"; it tries again 10 s later; the text stays | unchanged | politely |
| invalid submit | Submit or Ctrl+Enter, `validate` returns errors | the summary at the top, the fields' messages; focus to the summary in the press's task | grows: the person's own action (SP-7) | the summary, by focus |
| submitting | `validate` returns none | a save in flight settles, any change since saves at once (12: submitting forces a save), then `onSubmit(submitter)`; the primary busy (LS-8); no other saves | unchanged | the pending label, politely (Button) |
| submitted | `onSubmit` resolves | autosave stops; leaving writes nothing (the caller navigates) | — | — |
| submit refused | `onSubmit` rejects | the caller has shown why; the change is already saved; autosave resumes | — | the caller's dialog or notice |
| blocked | `blockedReasonId` (paused, read-only, a conflict) | Submit disabled with that reason, still focusable; nothing saves; Ctrl+Enter does nothing | unchanged | the reason, as Submit's description |
| leaving | hidden tab, `pagehide`, unmount (a route change), `beforeunload` | a changed draft saves at once; the browser asks first while anything is unsaved; once unmounted, a failed save is not retried | — | the browser's prompt |
| discarded | `discard()` after "Discard draft" is confirmed | no more saves, none on leaving | — | — |

## 6. Accessibility
- After a failed submit the summary takes focus (09 §11.3 #5); every failed press focuses it again. Each of its links focuses its field (CMP-21).
- The save status is a polite status region that exists before it says anything (09 §10.4, 4.1.3).
- Ctrl+Enter (Cmd+Enter) submits from any field and is the only shortcut (11 §15.5, 2.1.4). A field that already handled it (TextArea's own) is skipped, so it is sent once. A Button or a Select's trigger takes Enter as a press first (React Aria), so Ctrl+Enter there presses it.
- Plain Enter in a one-line field (any `input` but a button) doesn't submit *(12's proposal: no accidental implicit submission)*; in a TextArea it is a new line.
- Blocked: Submit keeps focus and says why (12 §3.0.2); the fields' own paused and read-only form is theirs (`aria-disabled` with the reason, the next step).

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Save status words | yes | LS-3 | ActionBar's reserved line |
| Error summary and messages | no | SP-7, LS-9 | inserted in the press's own task (11 §11.10) |
| Server outcomes | yes | 11 §11.10's table | never inserted: the caller's dialog or the notice bar, then `blockedReasonId` |
| Busy primary | no | LS-8 | Button keeps its box |

## 8. Nesting
- None: the form is not a card (12).

## 9. Motion
- None of its own.

## 10. Copy
- UX-11's three status strings (`SAVE_STATUS`); the time is the caller's, from the shared formatter (09 §9.4). The labels ("Submit", "Submitting…", "Ctrl+Enter submits", "Discard draft") are the caller's, from 09 §9.2 and W-03.
- "Copy text": each field's label, then its value, a blank line between fields, in the form's order; a RadioGroup gives its chosen words and a Select its shown value *(the format is 12's proposal)*.

## 11. Tests
- Files: `FormShell.tsx` is the form; `autosave.ts` is the draft's autosave (`SAVE_EVERY_MS`, `SAVE_STATUS`, `createAutosave`), plain code; `formText.ts` reads the fields' text for "Copy text", plain code.
- `FormShell.test.ts`: the order "Visible to", fields, ActionBar, with a primary Submit and no status for `submit-only`; a failed submit shows the summary at the top and the field's message, focuses the summary, sends nothing, and focuses it again on the next press; a sent form passes the pressed button's value once, its primary busy, deaf to Ctrl+Enter meanwhile; Ctrl+Enter and Cmd+Enter submit once from a one-line field and from a TextArea, and plain Enter in a one-line field is cancelled; `text()` and `copyText()` give every field labelled (TextField, TextArea, RadioGroup, Select).
- Autosave, with fake timers: one save 10 s after the first change, the status going "" → "Saving…" → "Saved 10:42 IST"; no save for content back as it was, or on leaving with no change; at most 6 saves in 60 s of typing (UX-11's measure); a failure says "Not saved: retrying" and retries 10 s later; `save()`, a hidden page and unmounting save at once; `beforeunload` is cancelled only while a change is unsaved; a submit lets the save in flight settle, saves the change since, then sends, and nothing saves after it is sent; a refused submit leaves the change saved and saving goes on; a failed forced save still sends, with no retries after; unmounting tries once, with no timed retries after; nothing saves while blocked, Submit is disabled with the reason, and it saves once that clears; `discard()` writes nothing on leaving.
- Journeys (UX-11's E2E: type, wait 11 s, reload): with SCR-04.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
- Decided here: the caller owns the draft and the errors, and FormShell owns the timing. A draft is compared by its JSON, and the draft it mounts with counts as saved, so loading writes nothing (UX-11: "Leave the page with no change and count none"). Saves are trailing: 10 s after the first change since the last save began. Saves run one at a time, because each If-Match needs the last version. Submitting forces a save (12 CMP-38, UX-11), although API-017's `SubmitBody` is `DraftBody` and carries the content too: a refused submit then loses nothing. So a submit cancels the timer, lets a save in flight settle, saves any change since, then sends, and ends autosave once sent. The caller reads the If-Match version when `onSubmit` is called, since that save may have just changed it. Once the form has unmounted, a failed save is not retried.
- Decided here: `blockedReasonId` covers paused, read-only mode and a conflict being decided (09 §9.5's dialog). After "Keep this one" the caller clears it and the draft saves. After "Load that version" the caller remounts the form with a new `key`.
- Not built: a router-level blocker for in-app navigation. Unmounting saves at once instead, and only a full unload gets the browser's prompt.
- Next: fields' paused and read-only form (`aria-disabled` with the reason, decided by AG-00), then the conflict Dialog wiring on SCR-04.
