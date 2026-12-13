# Owner input checklist: the release verdict

On 10 Dec the owner set the rule for the redesign releases. Before each release from v0.1.3 on goes to production, every piece of usability and UI input the owner has given is checked against what was built:

- **Everything matches:** the verdict is **yes**, and the release goes to production.
- **Anything does not match:** the verdict is **no**. The release stays on staging, the train stops, and the gap is fixed and checked again.

How a verdict is reached:
1. The building agent's own checks pass: `npm run check` and the e2e specs.
2. Screenshots of every screen in the release, at 1440×900 and 360 wide, use the staging demo data and hide the staging banner.
3. An independent Opus verifier, which did not build the work, checks each item below against the screenshots and the code. It answers PASS, FAIL or N/A for each item, with evidence: a file and line, or a screenshot and the region in it. When unsure, it answers FAIL.
4. The lead reviews the verifier's findings. The verdict is yes only when no applicable item fails.
5. The verdict and its evidence go to `pms-progress/verdicts/<version>.md` for the owner to read.

Items marked "all" apply to every screen in the release; the others apply where that screen is part of it.

## Look and feel

| # | The owner's input | It matches when | Applies to |
|---|---|---|---|
| O-01 | Premium, modern dashboard; not bare or dated | Screens read like the two reference dashboards: soft grey page, white large-radius cards, big tabular numbers, refined charts (gradient areas, dot grids, crosshair tooltips) | all |
| O-02 | A cohesive, in-sync design system | Each kind of thing has one look on every screen (ui-standards §4: card skeleton, KPI tile, chip, table, list row, buttons) | all |
| O-03 | Low cognitive load; things segregated | The standard's five checks pass (squint, one look, count, repeat, real screen); one question per card; no fact twice | all |
| O-04 | Manrope | Every text uses Manrope; no Inter remains | all |
| O-05 | One weight; hierarchy by size and opacity; bold sparingly | Weight 400 everywhere, 500 only for KPI values and the current nav item; no headings bold | all |
| O-06 | A strict type scale; no font cramming; clear hierarchy in lists | Only scale sizes; at most 2 sizes and 2 inks per list row, 3 sizes per card | all |
| O-07 | Strict spacing; spacing is part of the hierarchy | The ladder in ui-standards §2 holds; each level's gap is strictly larger than the one inside it | all |
| O-08 | Graphs get the attention | Charts are the strongest element in their cards; frame and headers stay quiet | screens with charts |

## Layout and density

| # | The owner's input | It matches when | Applies to |
|---|---|---|---|
| O-09 | Fewer scrolls, more context | At 1440×900 the page header, toolbar, KPI strip and the first row of cards fit without scrolling | all |
| O-10 | Equal heights; structured; overflow pages or scrolls inside | Cards in a row share one height; overflow scrolls in a ScrollArea or pages; no card grows | all |
| O-11 | KPI tiles spread with space-between | Label at the top, delta row at the bottom, value centred; baselines align with or without a unit | KPI strips |
| O-12 | Long forms and scrolled content reduced; overlays where possible | Create and edit happen in drawers or dialogs, in sections, not long pages | forms |
| O-13 | Compact, structured tables | DataTable everywhere; numbers right-aligned and in the last columns; header and row sizes as in the standard | tables |

## Components

| # | The owner's input | It matches when | Applies to |
|---|---|---|---|
| O-14 | Our own scrollbar | No native scrollbar anywhere; the ScrollArea thumb is 4 wide, inset, shows only while scrolling; the sidebar fits without scrolling at 800 high | all |
| O-15 | (13 Dec, replaces the 10 Dec hover sidebar) "When the bar is collapsed, it's not like a full height thing … a big long pill … an individual element in the screen." "When the panel is closed, when you hover on the logo, it reveals the … sidebar extendable thing", which extends it into the full sidebar. The sidebar popping up on hover is "counterintuitive … under optimized". "The main thing that is throwing off the entire platform is the sidebar. I want that sidebar to be great." | Closed, the sidebar is a floating pill as tall as its icons, set in from the window's edges, with radii and padding as in ui-standards 3.7d; it never opens on hover; pointing at or focusing the mark turns it into the open-sidebar button, and a click opens the full-height sidebar with labels and a close button; the choice is remembered from the first paint; opening and closing glide by transform and opacity with no layout shift (3.7e, 3.7f); tooltips beside the icons; no scrollbar at 1440×800 | shell |
| O-16 | Header icons and list icons must differ | A tinted tile appears only in card headers; list rows use a bare muted glyph | all |
| O-17 | No hover states | No hover styling on cards, tiles, rows or charts; nothing appears only on hover; controls may shift their own fill by one step | all |
| O-18 | A separate variant for each use | Page tabs, a view switch, PeriodPicker, FilterSelect and ComboBox are each used for their own job; no segmented row for data-driven sets | all |
| O-19 | Components scale (quarters to any number) | Periods use the PeriodPicker; data-driven sets never render inline; stress fixtures pass | all |
| O-20 | One skeleton per component (field study) | Card header slots in the fixed order; info tooltips instead of subtitles; legends carry totals; empty cards keep their height | all |

## Colour and meaning

| # | The owner's input | It matches when | Applies to |
|---|---|---|---|
| O-21 | Highlighted numbers coloured by status | Only the big KPI value (and its unit) takes its state's colour; averages coloured by pace; zero and neutral counts stay ink | KPI strips |
| O-22 | Every state colour-coded, kept apart | Chips take their tone and glyph from the one state map; Draft, Waiting for approval, Approved and Returned are four different families | all chips |
| O-23 | 9-box: green, amber and red zones, light fills with a border, labels smaller and lighter, little load from people icons | Zones as in ui-standards §4; count first; at most 3 avatars then +N | calibration |
| O-24 | Deltas coloured by meaning | A bad increase is red, a good one green | KPI strips |

## Content and flows

| # | The owner's input | It matches when | Applies to |
|---|---|---|---|
| O-25 | Human wording, not machine-written | Copy follows voice-and-tone.md; no stiff or robotic phrasing in any screenshot | all |
| O-26 | Targets: lower the load | Targets page as in ui-standards §8: one bar with a pace tick, the quarter stated once by a PeriodPicker, no breakdown row under the KPI strip, one filled button, inline filters | targets |
| O-27 | Tours for employees, managers and admins; admins get one merged tour | Tours run on first sign-in for each role; the admin offer is one combined tour | tour |
| O-28 | View-as for admins | View-as works, is clearly view-only, and its banner is plain | shell |
| O-29 | A landing page that gives an overview of the platform | Hero with a product preview, the six modules, how a quarter runs, the three roles; sign-in obvious; works at 360 | landing |
| O-30 | Design screens look real | Captures use demo data, show no staging banner, and contain no wrong values (no thousandths errors) | all captures |
| O-31 | Accessible | axe passes with no violations; focus is visible; targets at least 24; contrast passes | all |
| O-32 | Fast, fluid motion; zero layout shift | Motion only on transform and opacity with the motion tokens; reduced motion respected; CLS 0.000 | all |
| O-35 | (13 Dec) "Go through all the animations … the tutorials don't feel well animated." | Every kind of thing moves the one way ui-standards Motion gives it (tooltips, menus, dialogs, drawers and their steps, tabs, messages, data arriving, page changes); the tour starts, moves between steps on a page (the card glides, the spotlight cross-fades) and ends as its rule says, never jumping or jittering; nothing loops or animates on its own | all, tour |
| O-36 | (14 Dec) "The empty states … have nothing there … skeletons or primitives … it does not have to be data" | Every empty card and empty page shows the static placeholder its kind has in ui-standards (Empty card), with one centred muted line; no invented numbers; an empty quarter and a brand-new workspace both read as intentional at 1440 and 360 | all |

## Deliverables that come with the final release

| # | The owner's input | It matches when |
|---|---|---|
| O-33 | An SVG export of every finished screen and component, with editable text | `ui-screens/` holds screens, components and foundations; text is `<text>`/`<tspan>` in Manrope; layers are named by component |
| O-34 | Invitations by email, designed | The invitation email renders as designed; a test send is available (sending needs the owner's mailbox secrets) |
