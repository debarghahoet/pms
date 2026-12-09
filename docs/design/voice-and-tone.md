# Voice and tone

How the app talks. Every user-facing string follows this page: labels, headings, help text, empty states, errors,
toasts, dialogs and the tours. The aim is wording that reads as if a thoughtful colleague wrote it: plain, warm and
brief, with nothing that sounds generated.

## The voice

- **Plain.** Use everyday words. Say "goal", not "objective record"; "your manager", not "your accountable reviewer".
- **Brief.** One idea per sentence and one or two sentences per message. Cut anything the reader can infer.
- **Direct.** Second person, active voice, present tense: "You can edit this until Friday", not "This may be edited".
- **Calm and kind.** No pressure, no blame, no hype. Performance is a sensitive subject, so be matter-of-fact.
- **Useful.** Say what happened, then what to do next. If there is nothing to do, say nothing more.

## Patterns

| Kind | Pattern | Example |
|---|---|---|
| Button | Verb + object, sentence case, no full stop | Add goal · Send request · Save changes |
| Page title | The thing, not a sentence | Goals · Team targets · Calibration |
| Help text | One short line about what to enter or why | Shown to your manager when you submit. |
| Empty state | What goes here, then the one action | No goals this quarter yet. · Add goal |
| Success toast | What happened, past tense, short | Goal saved · Request sent to 4 people |
| Error | What went wrong and how to fix it, no blame | This email is already in use. Try another. |
| Confirmation | The consequence, then the choice | Delete this goal? Its key results go too. · Delete · Keep |
| Status | One or two words | On track · At risk · Waiting for approval |

## Avoid

These phrases make text sound generated or salesy. Rewrite any string that uses them.

- Openers and filler: "Here is…", "Here's what…", "Let's…", "It looks like…", "Note that…", "Simply…", "Just…",
  "Please note…", "In order to…".
- Buzzwords: seamless, effortless, unlock, empower, leverage, elevate, streamline, dive in, journey, robust,
  supercharge, game-changing.
- Over-explaining: a sentence restating the heading, or three reasons when one will do.
- Rhetorical lists of three ("clear, fast and simple") and stacked adjectives.
- Exclamation marks, "Oops", "Uh-oh", "Awesome", emoji.
- Hedging when the fact is known ("may", "might", "could potentially").
- Em dashes used for flourish. Prefer a full stop or a comma.
- Title Case In Running Text. Use sentence case everywhere except proper nouns.

## Words we use

Goal, key result, target, 1:1 (in navigation and headings; "one-on-one" in running text is fine), feedback,
review, calibration, grade, manager, report (a person who reports to you), team, department, admin.
Spelling follows Indian English, which matches British: organisation, prioritise, colour.

## Rules for changing strings

- Keep every key, placeholder (`{name}`, `${count}`), plural form and function signature exactly as they are.
- Never change these, which tests and the build depend on: the page heading "Sign in", the staging banner text
  "Staging — synthetic data", and any string the end-to-end tests assert (see e2e/).
- Keep accessible names meaningful on their own: "Edit goal Ship v2", not "Edit".
- If a test asserts the old wording, update the test to the new wording; never delete the assertion.
