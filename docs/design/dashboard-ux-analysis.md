# Dashboard UX: what the research says, and the rules this product follows

This page does three things:

1. It summarises published research on dashboards, speed, motion, overlays and onboarding.
2. It draws the insights that matter for a performance workspace.
3. It turns them into rules that can be checked on any screen. **Section 4 is binding for every screen in the app.**

Sources are listed in section 7. Where the brief for this product and the research pull in different directions,
section 6 says what was decided and why.

## 1. The laws that matter most on a dashboard

The "laws of UX" are heuristics drawn from psychology, not physical laws. Their collector says as much. They are
still the best short list of what people can and cannot do at a glance.

| Law | What it says | What it means here |
|---|---|---|
| Hick's law | The time to decide grows with the number and complexity of choices. | One primary action per screen. Short menus. Secondary actions go in a "More" menu. |
| Miller's law and chunking | Working memory holds only a handful of items, so people group things to cope. | No more than 5 to 7 figures in one group. Group related figures in a card with a heading. |
| Fitts's law | A target is faster to hit when it is large and close. | The primary action sits where the hand already is and is at least 44 px tall on touch screens. Destructive actions sit away from it. |
| Jakob's law | People expect a product to work like the others they already use. | Standard patterns: tabs, tables, cards, a close button at the top of an overlay, Escape to close, links that look like links. |
| Tesler's law | Some complexity cannot be removed, only moved. | The system takes it: sensible defaults, dates and periods filled in, the manager picked for you, numbers formatted. |
| Doherty threshold | Work flows when the system answers within about 400 ms. | Every click shows a response inside 100 ms and the result inside 400 ms, or shows progress. See section 3. |
| Aesthetic-usability effect | People judge a good-looking interface as easier to use, and forgive more. | Consistent spacing, alignment and type are not decoration. A misaligned screen is a defect. |
| Law of proximity, common region, similarity | Things that are close, share a container, or look alike are read as a group. | Spacing inside a group is smaller than spacing between groups. One card means one topic. The same thing looks the same everywhere. |
| Law of Prägnanz | People read the simplest shape they can. | Plain charts, few colours, no ornament. |
| Von Restorff effect | The item that differs is the one remembered. | Exactly one thing on a screen may be loud: the primary action, or the figure that needs attention. |
| Serial position effect | The first and last items in a list are remembered best. | The most important figure comes first, and the most used navigation items sit at the two ends. |
| Zeigarnik effect and goal-gradient effect | Unfinished tasks stay in mind, and effort rises near the finish. | Show progress as "2 of 5" with a bar. A started checklist is better than a tour. |
| Peak-end rule | An experience is judged by its peak and its end. | Finishing something gets a clear, pleasant confirmation, never a silent return to a list. |
| Postel's law | Be liberal in what you accept and strict in what you produce. | Accept "12,5", "12.5" and "12.50". Always show numbers one way. |
| Pareto principle | Most of the value comes from a small share of the features. | The home shows the few things people do every week, not everything they could do. |

## 2. What is specific to dashboards

Findings from the standard text on dashboard design and from usability research on data displays:

- **A dashboard is read at a glance.** Its job is to show what needs attention now. The classic definition asks for a
  single screen, because scrolling or switching screens forces people to hold figures in memory to compare them.
- **A number without context is noise.** The most common dashboard mistake after overflow is giving a measure with
  nothing to judge it by. Every figure needs a comparison: a target, the last period, or the expected pace.
- **Length and position are read fastest.** People compare bar lengths and positions on a line almost instantly.
  They judge areas and angles poorly. So bars and lines beat pies, and a ring or donut suits one share only, never a
  comparison of several.
- **Too much detail and too much decoration both hide the message.** Precision nobody needs (12.4372%), gridlines,
  borders, shadows, 3D and gradients all compete with the data. Remove what does not carry information.
- **Colour is for meaning.** If colour is everywhere, it can no longer point at the thing that matters. It must also
  never be the only signal, because many people cannot tell red from green.
- **Emphasis must match importance.** The best screen position goes to the most important figure, never to a logo,
  a greeting or navigation.
- **Focus on a few measures.** Guidance on dashboard fatigue suggests three to five headline measures per view.

## 3. Speed, motion and overlays

**Response time.** Three limits have held since the early 1990s:

| Limit | What the person feels | What the app must do |
|---|---|---|
| 0.1 s | "I did that." | Acknowledge every press at once: a pressed state, the overlay starting to open, the row updating. |
| 1 s | "The computer is working", but the train of thought holds. | Show the result, or a skeleton in the final layout. |
| 10 s | Attention is gone. | Never reach it without a progress indicator and a way out. |

**Motion.** Usability research puts most interface animation between 100 and 400 ms, and notes that animations are
far more often too long than too short:

- about 100 ms for small feedback such as a checkbox or a toggle;
- 200 to 300 ms for something large entering the screen, such as a dialog or a panel;
- 400 ms and above only for large movements, and it already feels slow.

Things entering should decelerate (ease out). Things leaving should be quicker than they arrived. Animating only
position and opacity keeps motion smooth, because the browser can do it without laying the page out again.

**Overlays.** A modal overlay takes away the rest of the app until it is dismissed, so it suits short, important
things and is a known annoyance for anything else. Published decision guidance lands in the same place:

- An overlay is right when the person should **keep their place**: looking at one record from a list, a short form,
  a confirmation.
- Prefer the lightest form that works. A side panel keeps the list visible. A dialog is for a decision. Do not block
  the whole interface when a part will do.
- A **full page** is right for long or multi-step work, and for anything people will want to link to or keep open
  beside something else.
- Never stack overlays. A second layer means the first should have been a page.

**Tutorials.** In a controlled study of app tutorials, people who skipped the tutorial did as well as those who read
it, or slightly better: task success 94% against 91%, and a higher ease rating (5.49 against 4.92 on a 7-point
scale). The study was small (70 people), but it matches wider observation: people want to start, not to read.
Help that is pushed at them is skipped. Help they can pull when they need it is used. Long walkthroughs are overused.

**Viewing as another person.** Products that let staff "log in as" a user converge on the same safeguards:

- keep the staff member's own identity and record who viewed whom, when and why;
- show a permanent banner with the time left and a way out;
- keep sessions short (30 minutes is common);
- limit who may do it and to whom;
- beware side effects, such as changing "last seen" times or sending notifications in the person's name.

Raw "login as", where the staff member simply becomes the user, is described as an anti-pattern.

## 4. Rules for this product

Each rule can be checked by looking at a screen or reading its code.

### Layout and hierarchy
1. **The answer comes first.** The top of every dashboard view shows what needs the person's attention, before any
   greeting, illustration or secondary figure.
2. **At most 5 headline figures in a row, and at most 7 cards above the fold at 1280 x 800.** Anything more goes
   behind a tab, a filter or "View all".
3. **One primary action per screen**, in the page header. Every other action is secondary or sits in a menu.
4. **One card, one topic.** A card has a heading that names the topic, and never mixes two.
5. **Spacing shows grouping.** Space inside a group is smaller than space between groups, using the spacing tokens.
6. **The same thing looks the same everywhere.** A status, a person, a date or a progress bar has one look across
   all areas.

### Numbers and charts
7. **No naked numbers.** Every headline figure carries a comparison: a target, the change since the last period, or
   the expected pace. If there is none yet, say "No earlier period" in plain words.
8. **Bars and lines for comparing, a ring for one share.** No pie charts, no 3D, no gradients, no gridlines that
   carry no value.
9. **Only the precision that matters.** Percentages as whole numbers, money and counts in the Indian number format,
   dates in one format. Figures in tables use tabular numerals and align right.
10. **Colour means status, and never alone.** Every status has a word and, where there is room, an icon.
11. **Every figure opens what is behind it.** A tile or a bar is a link to the records it counts.
12. **Filters live in the URL.** A view can be bookmarked, shared and returned to with Back.

### Navigation and choices
13. **No more than 8 items in the main navigation**, and no more than 7 choices in any one menu or tab row.
14. **Defaults do the work.** Period, owner, dates and manager are filled in. A form asks only for what the system
    cannot know.
15. **Familiar patterns only.** Tabs, tables, cards, dialogs and side panels behave as they do in the products
    people already use.

### Overlays
16. **Overlays first, for anything short.** A record's details open in a side panel over its list. Create and edit
    forms of about 7 fields or fewer open in a dialog or side panel. Confirmations are dialogs.
17. **A full page for long work.** Writing that takes more than about a minute (a self review, a manager's
    assessment, a feedback response) gets a page of its own, so it can be saved, left and returned to.
18. **Every overlay has an address.** Opening one changes the URL, the URL opens it directly, and Back closes it.
19. **Never two overlays deep.** A confirmation on top of a side panel is the only exception.
20. **Every overlay closes three ways:** its close button, Escape, and a press outside. Focus moves into it when it
    opens and returns to where it came from when it closes.

### Speed and motion
21. **Every press is acknowledged within 100 ms**, and its result or a skeleton in the final layout shows within
    400 ms. A write updates the screen at once and puts things back with a clear message if the server refuses.
22. **Nothing ever blocks the whole page on a spinner.** Loading is shown where the content will be, in its final
    shape, so nothing shifts when it arrives.
23. **Motion uses only the motion tokens** (120, 160 and 200 ms), **and only position and opacity.** Leaving is
    quicker than entering. Nothing loops, bounces or draws attention to itself.
24. **Reduced motion means no motion.** With the system setting on, nothing moves.
25. **Zero layout shift.** Nothing on screen moves because something else loaded, opened or animated.

### Writes and feedback
26. **Every write ends with a visible result:** a toast for success, an inline message beside the field for a
    problem. Never a silent return.
27. **Finishing is marked.** Completing a checklist, submitting a review or closing a goal gets a clear
    confirmation that says what happens next.
28. **Forgiving input.** Accept numbers and dates in the common ways people type them. Say what is wrong in plain
    words next to the field, and keep what was typed.

### Empty, loading and error states
29. **Every list has all three.** Empty states say what belongs there and offer the one action that fills it.
    Errors say what failed and offer "Try again".
30. **An empty workspace still looks finished.** A new person sees a checklist of first steps, never a blank page.

### Onboarding
31. **The tour is offered, never forced**, runs to 7 steps or fewer, can be left at any step, and can be started
    again from the person menu.
32. **A checklist does the teaching.** Each audience (everyone, managers, admins) gets a short list of first
    tasks, ticked off from real activity, with progress shown as "2 of 5".
33. **Help appears where it is needed:** a hint beside a control beats a paragraph at the top of a page.

### Viewing as another person
34. **View only.** An admin viewing as someone cannot change anything, and never sees that person's private notes
    or the feedback answers they gave.
35. **Always visible, always recorded.** A banner names the person and the time left and offers Exit. Starting
    needs a reason, and start and stop are written to the audit log. A session ends by itself after 30 minutes.

### Access for everyone
36. **Keyboard and screen reader first-class:** every action is reachable by keyboard, focus is always visible, and
    text meets a contrast of 4.5 to 1.
37. **Works at 390 px wide:** tables become cards, side panels become bottom sheets, and touch targets are at least
    44 px.

## 5. How the main screens apply the rules

| Screen | What leads | Overlays | Charts |
|---|---|---|---|
| Home | "Needs your attention", then up to five tiles with a change against the last period | A tile opens the records behind it in a side panel | A ring for overall goal progress, bars for goals by status, small trend lines on tiles |
| Goals | The person's goals with progress and status | Goal details, key result updates, comments and the change log in a side panel; create and edit in a dialog | A progress bar per key result |
| Targets | Achievement against target, with pace | Add entry and edit target in a dialog; history in a side panel | Bars for achievement, a trend line for entries |
| 1:1s | The next meeting and open action items | Schedule in a dialog; the meeting itself is a page, since people write in it | None |
| 360 feedback | What I owe others, then what is about me | New request in a side panel; results in a side panel; the response form is a page | Bars for averages by group |
| Reviews | What is due from me | The cycle set-up in a side panel; the assessment form is a page; calibration opens a person in a side panel | Bars for the grade distribution, a three-by-three grid for performance against potential |
| Insights | Five headline figures | A figure opens the people behind it in a side panel | Bars and rings |
| People | Search | A person's details and the add and edit forms in a side panel | None |

## 6. Where the brief and the research differ

- **"Use overlays wherever possible."** The research supports overlays for keeping context and warns against using
  them for long work or stacking them. Rules 16 to 20 follow the brief for everything short, give each overlay an
  address so it never becomes a dead end, and keep long writing on a page (rule 17). That exception is the research's
  one firm limit.
- **"A tutorial flow for employees, managers and admins."** All three exist. Because the evidence is that pushed
  tutorials are skipped and do not improve success, each is short, offered once and never forced (rule 31), and
  each is backed by a checklist of real first tasks (rule 32), which is the part the evidence favours.
- **"Login as."** Built as view-only viewing with a banner, a reason and an audit record (rules 34 and 35). Acting in
  another person's name would let an admin read private notes and unmask anonymous feedback, both of which the
  product promises not to allow, and would attribute the admin's actions to the employee.
- **"Fast and fluid animations."** Fast wins where the two conflict. Motion is short and purposeful (rule 23), and
  the bigger gain in felt speed comes from answering every press at once and never blocking the page (rules 21
  and 22).

## 6a. Field study: a large cloud platform's metrics dashboard (10 Dec)

The owner shared a screenshot of a mature infrastructure dashboard: about 20 panels on one page that still reads calmly. It stays calm because a few components repeat, each with a fixed anatomy and a few variants made for one use each. What it does, and what this product takes from it:

| Observation | What it does | What we take |
|---|---|---|
| One card anatomy everywhere | Every panel has the same header (title, an info icon for the definition, compact controls on the right, an expand button) over a plain body. The variety is inside the body: a bar chart, a line chart, a table, a ranked list, a map. | One Card with fixed header slots and body variants (ui-standards §4, "Component anatomy"). |
| Definitions behind an info icon | No subtitles: the meaning of a metric is one hover or focus away. | Definitions go in an info tooltip next to the title, never in a subtitle line. |
| Legends carry the numbers | "2xx 23 · 3xx 23 · 4xx 0": the legend is also the summary, so the totals are not repeated elsewhere. | Chart legends show each series' total. |
| A compact KPI strip | Seven tiles: a label, a value, a delta and a sparkline along the bottom edge. More tiles scroll sideways behind an arrow; they never shrink. | KPI tiles keep a minimum width. More than four scroll in a ScrollArea with a next arrow. |
| Deltas coloured by meaning | Requests up is green; CPU time up is red. The colour follows whether the change is good, not whether it went up. | Each metric declares whether up is good. Delta chips are green for a good change and red for a bad one. |
| The same switch at three sizes, three uses | Page sections in a top bar; "Count / RPS" as a small two-option switch in a card header; "All 2xx 3xx 4xx 5xx" as a filter on a table. | Separate variants for page tabs, a card-header view switch (small) and a fixed filter set (ui-standards §4, "A separate variant for each use"). |
| Empty cards keep their size | "No data available" is centred in a card of full height. A fixable case adds one button ("Enable in Settings"). | An empty card keeps its row height, with one muted line and at most one action. |
| A summary row | The active deployment is one row of label-over-value columns, some with an inline bar or sparkline. | A summary row for detail-page headers: a goal's owner, period, progress, status and last update. |
| A ranked bar list | Locations by count: label, thin bar, number on the right. | A bar list for "top N" breakdowns (by department, by team), at most five rows, then "View all". |
| An expand button on every chart | Opens the panel bigger. | Chart and table cards may expand into a full-width drawer, with the same chart larger and its data as a table. |
| Buttons by rank | One filled button in the header; outlined secondaries beside it; icon buttons for refresh and settings. | Unchanged: one filled button per page (ui-standards §4). |

## 7. Sources

- Laws of UX, a collection of the heuristics in section 1: <https://lawsofux.com/>
- "Dashboards: Making Charts and Graphs Easier to Understand", on preattentive attributes and chart choice, Nielsen
  Norman Group: <https://www.nngroup.com/articles/dashboards-preattentive/>
- *Information Dashboard Design* and the essay "Common Pitfalls in Dashboard Design" by S. Few (Perceptual Edge),
  summarised in "Why Most Dashboards Fail":
  <https://blogs.ischool.berkeley.edu/i247s13/files/2013/02/WhyMostDashboardsFail.pdf>
- A review of the same book: <https://uxmatters.com/mt/archives/2007/04/book-review-information-dashboard-design.php>
- "Conquering dashboard fatigue", on limiting headline measures:
  <https://interworks.com/blog/2025/03/31/conquering-dashboard-fatigue/>
- "Response Times: The 3 Important Limits", Nielsen Norman Group:
  <https://www.nngroup.com/articles/response-times-3-important-limits/>
- "Executing UX Animations: Duration and Motion Characteristics", Nielsen Norman Group:
  <https://www.nngroup.com/articles/animation-duration/>
- "Choosing the right easing", web.dev: <https://web.dev/articles/choosing-the-right-easing>
- "Modal & Nonmodal Dialogs: When (& When Not) to Use Them", Nielsen Norman Group:
  <https://www.nngroup.com/articles/modal-nonmodal-dialog/>
- "Modal vs. Separate Page: UX Decision Tree", Smashing Magazine:
  <https://www.smashingmagazine.com/2026/03/modal-separate-page-ux-decision-tree/>
- "Mobile Tutorials: Wasted Effort or Efficiency Boost?" and "Onboarding Tutorials vs. Contextual Help", Nielsen
  Norman Group: <https://www.nngroup.com/articles/mobile-tutorials/> and
  <https://www.nngroup.com/articles/onboarding-tutorials/>
- On viewing as another user: Ory's guide to user impersonation
  (<https://www.ory.com/docs/guides/user-impersonation>), Harness's documentation
  (<https://developer.harness.io/docs/platform/role-based-access-control/user-impersonation>) and a write-up of its
  side effects (<https://workos.com/blog/user-impersonation-side-effects>).

Limits of this analysis: the tutorial study is small and was run on mobile apps; the dashboard guidance comes from
practitioner texts, not experiments; and several sources were read as summaries, not in full. The rules lean on the
points where independent sources agree.
