# Building a workspace area in the SPA

One page for a module agent. Copy `apps/pms-web/spa/areas/home`: it is the worked example of everything below, with its test.

**Binding for every screen:** `docs/design/dashboard-ux-analysis.md`, section 4, "Rules for this product" (rules 1 to 37). Read it before you design a page; reviewers check each rule. Sections 10 to 15 below are how this codebase meets the rules on overlays, feedback after a write, motion, figures and charts, the guided tour, and view-only mode.

The areas are home (`/home`), goals (`/goals`), targets (`/targets`), one-on-ones (`/one-on-ones`, id `one_on_ones`), feedback (`/feedback`), reviews (`/reviews`), insights (`/insights`) and people (`/people`), registered in `router.tsx`'s `AREAS`, in the navigation's order. The site root `/` goes to `/home`, and so does a sign-in with no return address (`SITE_HOME` in `routing/shell.tsx`; the Worker's `HOME_PATH` in `src/routes/google.ts` says the same). Insights' navigation item shows only to people with `workspace.manager` or `workspace.admin`, a manager or an admin.

Your area is `apps/pms-web/spa/areas/<name>/`. Touch nothing outside it: the router, the shell, `shared/` and `testing/` already serve you. The server side is `docs/dev/workspace.md`. Endpoint ids and type names in the examples below are made up: use your contract file's (`packages/contracts/api/ws-<module>.ts`).

| File | Holds |
|---|---|
| `area.ts` | The routes, eager. Imports only `copy.ts`, `queries.ts`, `skeleton.tsx` and small pure route facts (`route.ts`, `tabs.ts`: the query string, the tab list) |
| `copy.ts` | Every word the area shows, as one `as const` object |
| `queries.ts` | `queryOptions`, loader functions and the area's endpoint names. Write hooks may sit in `mutations.ts` |
| `skeleton.tsx` | The routes' `pendingComponent`s (eager, so keep it small: it may reach only what draws boxes) |
| `pages.tsx` | The page components, which only compose the parts below. The area's lazy chunk |
| `components/<context>/`, or `list/`, `detail/`, `forms/` | One component a file, 150 lines at most, each folder with its own `*.module.css`. Pure helpers beside them (`model.ts`) |
| `lazy.ts` | `React.lazy` parts that load as their own chunks (a drawer, a form, a manager-only view), each shown with a skeleton of the same box |
| `*.module.css` | Only what the kit and `shared/layout` don't give. Tokens only, inside `@layer components { }` |
| `pages.test.ts`, `structure.test.ts` | Tests through the fake Worker (shared builders in `fixtures.ts`), and the area's import and size rules checked from its source |

Code two areas need goes in `shared/` (for example `shared/tasks.ts`, a task's link and due badge for My tasks and Home), never an import from another area. `areas/_kit` is the documented exception: shared page parts (`Kpi`, `MoreOptions`, `StepIndicator`). Home's `structure.test.ts` is the model for an area's structure test.

## 1. Routes

Add each route to your `area.ts` as its own `const`, then list it in the area's `routes`. The router picks them up; do not edit `router.tsx`.

```ts
const ObjectivePage = lazyPage(() => import('./pages.tsx'), 'ObjectivePage');

const objectiveRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/goals/objectives/$id',
  staticData: { title: GOALS.objective.title },          // the tab's title while loading, and the skeleton's h1
  loader: { handler: ({ context, params }) => loadObjective(context.queryClient, context.api, params.id), staleReloadMode: 'blocking' },
  pendingComponent: ObjectivePending,
  component: ObjectivePage,
});

export const goalsArea = { id: 'goals', routes: [goalsRoute, objectiveRoute], prefetch: GoalsPage.preload } as const satisfies Area;
```

- One `const` per route. A route created inside the `routes` array turns the whole tree's types into `any`.
- Every `component` is a `lazyPage`, so no page is in the eager bundle. Most areas load all pages from `pages.tsx`; an area whose pages share little may point each route at its own file (`feedback/list/FeedbackPage.tsx`). Never import a page statically from `area.ts`.
- Keep the area's export name (`goalsArea`), its `id` and its base path: the router imports the first, the navigation's prefetch matches the second (one-on-ones is `one_on_ones`), and the navigation links to the third. Filters and tabs live in the query string (`validateSearch`), not in new paths.
- In a page, read the route with `getRouteApi('/signed-in/goals/objectives/$id')`: `useLoaderData()`, `useParams()`, `useSearch()`.
- Links: the kit's `Link` with an `href`, or `useNavigate()`; both stay inside the app.

## 2. Reading data

A page's data comes from its route's loader, so the page renders once, with its data. Do not fetch in `useEffect`, and do not use `useQuery` for the page's main read.

```ts
// queries.ts
export const objectivesQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['goals', 'objectives'] as const,            // start every key with your area's name
    queryFn: async ({ signal }) => (await api.request(WS_OKR_ENDPOINTS['API-200'], { signal })).data,
  });

export const loadObjectives = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, objectivesQuery(api));
// a read by id: the API's NOT_FOUND or FORBIDDEN becomes "Page not found"
export const loadObjective = (queryClient: QueryClient, api: ApiClient, id: string) =>
  loadQuery(queryClient, objectiveQuery(api, id), { missing: 'page' });
```

`loadQuery` (`shared/load.ts`) answers `{ data, outOfDate }`. What this visit read in the last minute (`KEPT_FRESH_MS`) is served as it is, so a return to a page paints at once with no skeleton; older, it reads again and the page waits for it as a first visit does. Every write through the client marks all kept reads stale (`routing/keptFresh.ts`), so what a write changed is read again on the next arrival:

| Loader data | The page shows |
|---|---|
| `data === null` | `<Page title><PageError>Your goals couldn't be loaded.</PageError></Page>` |
| `outOfDate` | the data, with `<PageError variant="warning" />` above it |
| otherwise | the data, or its empty state |

A loader that needs two reads awaits both with `Promise.all` and returns both results. Parameters go through the typed client: `api.request(endpoint, { params, query, signal })`.

`useWorkspace()` (`shared/workspace.ts`) gives any component `api`, `queryClient`, `system` and `session`. A picker that searches as the person types is `PersonPicker` (section 5), which already does this; any other search as the person types may use `useQuery` with `api` from it.

## 3. Writing

Every write is a POST through `useWrite` (`shared/write.ts`). It sends one request with a new `Idempotency-Key` (which marks every kept read stale), then runs this page's loaders again, then calls `onDone`. The button stays busy until the new data has been read.

```tsx
const save = useWrite(
  (api, body: WsOkrObjectiveBody, idempotencyKey) =>
    api.request(WS_OKR_ENDPOINTS['API-201'], { body, idempotencyKey }).then((answer) => answer.data),
  {
    invalidates: [['home']],
    onDone: () => {
      setOpen(false);
      toast.success(GOALS.created);                         // every write that succeeds says so (section 11)
    },
  },
);

<Button variant="primary" isPending={save.isPending} pendingLabel={GOALS.saving} onPress={() => save.mutate(values)}>
  {GOALS.save}
</Button>
{writeMessage(save.error) ? <InlineMessage variant="error" live>{writeMessage(save.error)}</InlineMessage> : null}
```

- `invalidates` lists other areas' query-key prefixes the write changed. Your own page needs none.
- The page stays on screen while its data is read again: no skeleton, and an open dialog or drawer stays open until `onDone` closes it.
- Success is a toast, a refusal is an inline message beside the button: section 11.
- Numbers go to the API in thousandths: `toThousandths(12.5)`, and back with `fromThousandths`.

## 4. Errors

| What failed | Who shows it | What you do |
|---|---|---|
| 401, session ended | The shell: it goes to sign-in and comes back | Nothing |
| No answer, paused, read-only, maintenance | The shell's notice bar or full page | Nothing: `writeMessage` returns null for these |
| A read | Your page | `PageError`, as in section 2 |
| A refused write (400, 403, 409, 422) | Your form | `writeMessage(save.error)` beside the submit button; `invalidFields(save.error)` names the fields, and you give each its own `errorMessage` |

Never show an error code or a raw message from a thrown error. Check what you can before sending: a required field is the field's own error, not the API's.

## 5. Forms

| Form | Use |
|---|---|
| Short: about seven fields or fewer (new objective, check-in on a key result, invite a person) | A `Drawer` (the default for create and edit; `size="lg"` for two columns) or a `Dialog variant="form"` (a reason or one choice before an action). Each takes a `title`, the fields as children (`TextField`, `TextArea`, `Select`, `DateInput`, `RadioGroup`, `Checkbox`, `NumberField`, `ComboBox`, `PersonPicker`) and its buttons (`footer` on the Drawer, `actions` on the Dialog): a Cancel `Button slot="close"`, then the primary `Button`, which runs `useWrite`. Control it with `isOpen` and `onOpenChange`, and close it in `onDone`. Section 10 has the worked example |
| Long, or one that saves drafts (a review, a 360 response) | Its own route with `<Page width="measure">` and `FormShell` |

- Choosing a person (owner, reviewer, participant) is always `PersonPicker` from `shared/PersonPicker.tsx`; never build another. See below.
- Never put a `FormShell` inside a `Dialog` or a `Drawer`: FormShell owns a fixed action bar and autosave, and an overlay has its own footer.
- Never open an overlay from inside another, except a confirm `Dialog` over a `Drawer` (rule 19).
- One primary button per view. Its label names the action ("Create objective", never "OK" or "Submit").
- A disabled button always says why: `disabledReasonId` points at visible text.
- Every field has a visible label. Errors appear on the field, on blur or on submit, never while typing.
- A destructive action (delete, close a cycle) asks in a `Dialog variant="confirm"` with a `danger` button that names what is deleted.
- While a dialog's or drawer's write runs, set `isKeyboardDismissDisabled` (and on a Drawer `isDismissable={false}`), so Escape or a press outside can't close it under the request.

### The person picker

`PersonPicker` is a labelled `ComboBox` that searches the organisation's active people (API-341, `GET /api/v1/org/people`) as the person types, and hands back the chosen person's id and display name. It is controlled:

```tsx
const [owner, setOwner] = useState<PickedPerson | null>(null);   // { id, displayName }
<PersonPicker label="Owner" value={owner} onChange={setOwner} excludeIds={[session.person.id]} isRequired errorMessage={ownerError} />
```

- `label` is required and says who this person is to the thing ("Owner", "Reviewer"); `value` is the chosen person or `null`, and `onChange` gets the chosen person, or `null` when the field is emptied. To show an existing choice (an edit form), pass `{ id, displayName }` from what you already loaded: the name appears at once, with no read.
- `excludeIds` leaves people out of the list: the signed-in person where they can't choose themselves, or those already chosen. `description`, `errorMessage`, `isRequired`, `autoFocus`, `size`, `placeholder` and `className` pass through to the field.
- It reads nothing until the field is focused or typed in, then lists the first people by name. Each search waits for a 250 ms pause in the typing and matches the start of any word of a name or of a work address. A search in flight shows the indicator turning in the chevron's place, and "Searching people…" in an empty list; no match says so in words, and a failed read says that people couldn't be loaded. The field's box never changes size.
- The list shows at most 50 people (the endpoint's limit) with their designation and department on a second line. A person the server can't offer (not active, or suspended) is never in it, so a form must still handle a refused write for a person who left since.
- In a test, answer API-341 with `on(WS_ORG_ENDPOINTS['API-341'], ({ query }) => ({ items }))`; `shared/PersonPicker.test.ts` has the pattern.

## 6. Page layout

Everything comes from `shared/layout.tsx` and `@pms/ui`. Write CSS only for what neither has.

```tsx
<Page title={GOALS.title} purpose={GOALS.purpose} actions={<Button variant="primary">{GOALS.create}</Button>}>
  <CardGrid columns={4} dense>
    <StatTile label="On track" value="7" unit="of 12" />
  </CardGrid>
  <Section title={GOALS.mine} action={<Link variant="standalone" href="/goals?view=team" goTo>{GOALS.team}</Link>}>
    <CardGrid columns={3} as="list">
      <Card as="li" variant="interactive" heading={objective.title} href={`/goals/objectives/${objective.id}`}>…</Card>
    </CardGrid>
  </Section>
</Page>
```

| Need | Use |
|---|---|
| The page frame and its one `<h1>` | `Page` (`width="wide"` by default; `"measure"`, 640 px, for forms and reading). It takes PageHeader's props: `title`, `purpose` (required: one muted line saying what the screen is for, in the reader's words, ui-standards 5.8; the skeleton passes the same words), `back`, `actions`, `status`, `meta`. Under the header, the screen's job comes first and its summary figures after it |
| A titled block, with one optional action | `Section` |
| Cards or tiles in equal columns | `CardGrid`: as many equal columns as fit, up to `columns` (2, 3 or 4), each at least 200 px wide (160 px with `dense`). It has no breakpoints: beside the sidebar, the window's width is not the page's |
| A page's summary strip of 3 or 4 figures | `Kpi` from `areas/_kit` in a `CardGrid`: a headline figure, a comparison line, an optional meter or sparkline, and a link to the records it counts |
| A long or optional part of a form | From `areas/_kit`: `MoreOptions` (required fields first, the rest in a closed disclosure that opens itself while a field inside has an error), `StepIndicator` (a stepped drawer), `SectionOutline` or `ProgressStrip` (a sticky outline or strip beside or above a long form) |
| A surface | `Card` (`variant="interactive"` with `href` makes the whole card a link) |
| A figure | `StatTile` |
| Progress towards a number | `ProgressBar`, with the figures in words beside it |
| A status | `StatusChip`: always a word, the tone only supports it |
| A person | `Avatar` beside their name |
| A table of records | `DataTable` (give it `empty`, an `EmptyState`; `loading` is for a table that loads after its page) |
| A hierarchy (objectives and their children) | `Tree` |
| A history (check-ins, comments, status changes) | `Timeline` |
| Views of one page | `Tabs`, with the tab in the query string |
| Filters and bulk actions above a list | `Toolbar` |
| Row or card actions | `Menu` |
| A message in the page | `InlineMessage` |

Rules the lint and the reviewers check:

- Tokens only: no px, no hex, no colour functions. Spacing from `--space-*`, radii from `--radius-*`, type from `--text-*`.
- Media queries only at `600px` and `1024px`. Check your page at 1280 and at 390 wide.
- Nothing moves after first paint. Reserve the box for anything that arrives or changes: a fixed row height, `min-block-size`, `helper=""` on a StatTile, a chip row that is a chip high even when empty.
- Hover, focus and selected states change colour only, never size.
- Never truncate text with an ellipsis; let it wrap (`overflow-wrap: anywhere`).

## 7. Loading and empty states

Loading: give every route with a loader a `pendingComponent`. The router shows it once a later load (a change of page or quarter) has taken 300 ms. On the first load of a visit the signed-in layout (`routing/shell.tsx`) draws the shell and your `pendingComponent` in the page box from the first paint, because the router keeps a pending layout on screen until the whole route has loaded: a skeleton may therefore be drawn before the session has answered, and `useWorkspace().session` is then nobody's (no capability); it is drawn again, as a new element, once the session is in. Regions inside a `<Page busy>` show their bars at once (`SkeletonNow`), and the content that replaces a skeleton fades in once (`--motion-fast`, in `Page`), also when the page stays mounted under its skeleton.

- Quick: `pendingComponent: () => <PageSkeleton title={GOALS.title} layout="cards" columns={3} />` (or `layout="list"`).
- Exact, for a page whose boxes differ: your own `<Page title busy>` with the page's real sections and headings, and `SkeletonBar`s where data text will be. Share the card or row component between the page and its skeleton, as Home's `components/attention/AttentionItem.tsx` does with `AttentionItemSkeleton`. `SkeletonCards` and `SkeletonRows` fill a section.

Empty: every list has one. Say what there is none of, why, and give the one thing to do.

```tsx
<PageEmpty title={GOALS.empty.title} action={<Button variant="primary" onPress={create}>{GOALS.create}</Button>}>
  {GOALS.empty.body}
</PageEmpty>
```

Pass `level={3}` inside a `Section`. Leave `action` out for a person who can do nothing about it, and say who can. Production starts with an empty database: build and test the empty state first.

## 8. Titles and copy

- `staticData.title` on the route, and the same words as the `Page` title. A page about one thing may name it once loaded: "Objective: Grow renewals".
- All words in `copy.ts`. Plain words, sentence case, no jargon. Dates through `spa/format.ts`.
- No real names, companies or products anywhere. Test people are roles: "Tech Manager A", addresses end in `@synthetic.example`.

## 8a. Page changes

A change of page cross-fades: the router runs it inside the browser's view transition (`defaultViewTransition` in `router.tsx`, from `routing/pageTransition.tsx`), and only the content area takes part. `PageOutlet`, the one box both layouts put the page in, carries the transition's name; the header, the navigation and the notice bar never animate. The fade is opacity only, for `--motion-base`, and nothing is drawn under `prefers-reduced-motion`. It runs for a change of path only, not for the first page of a visit nor for a tab or filter that changes only the query string, nor while a guided tour is on the screen (the browser draws a view transition above everything, the tour's dim included; the tour fades its own spotlight and card instead), and a browser without view transitions swaps at once. An area does nothing for it, and must not give any element `view-transition-name` (a name must be unique in the document).

## 9. Testing with the fake

Tests run the real app on a fake Worker. Register an answer for any contract endpoint with `on`; you never edit `spa/testing`.

```ts
// @vitest-environment happy-dom
const worker = signedIn({}, {
  ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ items })),                         // a read
  ...on(WS_OKR_ENDPOINTS['API-204'], ({ params }) => apiError('NOT_FOUND', 404)), // `:id` is in params
  ...on(WS_OKR_ENDPOINTS['API-201'], ({ body }) => {                              // a write that the next read sees
    items.push({ ...OBJECTIVE, title: body.title });
    return items.at(-1);
  }),
});
const { go, router } = await openApp('/goals', worker);
```

- `on(endpoint, reply)`: `reply` gets `{ params, query, body }`, read with the contract's schemas. Return the response's data, or a `Response` (`apiError(code, status, details)`).
- The answer is checked against the contract. A fixture that doesn't match fails the test and names the field.
- `signedIn(session?, answers?)` has a session, an empty task list and an empty organisation (`ORG_ME`). Pass `{ roles: [...] }` or your own API-340 answer for an admin or a manager.
- `wsPerson(1, 'Tech Manager A')` and `fakeId(7)` make people and ids. `worker.calls` lists every request; `worker.requests` has their bodies and headers.
- The shell reads the person's preferences once a page load for the guided tour (`GET /api/v1/org/prefs`, API-345). The fake answers it 404 unless you register it, and then the tour offers nothing. So an exact `worker.calls` list has that entry in it: filter it out (`worker.calls.filter((call) => call !== 'GET /api/v1/org/prefs')`) or assert with `toContain`. Never register API-345 with stored tours unless you test the tour: the offer is a modal dialog, and it makes the rest of the page inert.
- A toast is in the document while it shows: `await screen.findByText(GOALS.created)` finds it. `toast.clear()` in `afterEach` keeps one test's toasts out of the next.
- Cover, for each page: the data, the empty state and its action, a failed read and its reload, the skeleton, and each write's success and refusal. `areas/home/pages.test.ts` has the first four.
- Import your `pages.tsx` in `beforeAll`, so a slow first import doesn't time a test out.

Check your own files only, one test file at a time:

```sh
npx tsc --noEmit -p tsconfig.spa.json
npx eslint apps/pms-web/spa/areas/<name>
npx stylelint "apps/pms-web/spa/areas/<name>/*.css"
npx vitest run --project node apps/pms-web/spa/areas/<name>/pages.test.ts
```

## 10. Overlays

Rules 16 to 20 of the UX rules. Short things happen over the page, so the person keeps their place:

| What | Use |
|---|---|
| A record's details, opened from its list (an objective, a target's history, a person) | `Drawer` over the list, tied to a query-string key with `useSearchOverlay` |
| Create or edit, about seven fields or fewer | `Drawer` (or `Dialog variant="form"` for a reason or one choice), as in section 5 |
| Are you sure? (delete, close a cycle, release ratings) | `Dialog variant="confirm"` |
| Long writing (a self review, a 360 response, a meeting's notes) | Its own page with `FormShell`, never an overlay |

- One overlay at a time. The only stack allowed is a confirm `Dialog` over a `Drawer`.
- Never a `FormShell` inside a `Drawer` or a `Dialog`.
- The `Drawer` closes by its close button, Escape and a press on the scrim, and is a bottom sheet below 600 px. The `Dialog` has no close button and no scrim press: it closes by a named button (`slot="close"`) or Escape.
- Focus moves in and comes back to the opener by itself. Do not move it yourself. Moving focus inside an open overlay is yours to do (from a form back to the button that opened it, as goals' drawer does), and so is moving it when the control that had it leaves the page (a row that was approved, a list that was hidden): send it to the next row's control or to the heading that replaces it.

**A record's details, with an address.** The URL opens the drawer directly, Back closes it, and the list under it is not read again (a change of query string alone does not rerun the route's loader). `useSearchOverlay` (`shared/overlay.ts`) does the history: closing a drawer the person opened goes Back, and closing one the page arrived with open drops the key from the same entry.

```ts
// area.ts: the key in the route's query string. Return every key, set or undefined (exactOptionalPropertyTypes).
function goalsSearch(search: Record<string, unknown>): { objective?: string | undefined; view?: 'mine' | 'team' | undefined } {
  return {
    objective: typeof search.objective === 'string' && search.objective !== '' ? search.objective : undefined,
    view: search.view === 'mine' || search.view === 'team' ? search.view : undefined,
  };
}

const goalsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/goals',
  staticData: { title: GOALS.title },
  validateSearch: goalsSearch,
  // no loaderDeps for `objective`: opening the drawer must not read the list again
  loader: { handler: ({ context }) => loadObjectives(context.queryClient, context.api), staleReloadMode: 'blocking' },
  pendingComponent: GoalsPending,
  component: GoalsPage,
});
```

```tsx
// pages.tsx
import { Button, Card, Drawer, InlineMessage, SkeletonBar, SummaryList } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useWorkspace } from '../../shared/workspace.ts';

export function GoalsPage(): ReactNode {
  const { data } = goalsApi.useLoaderData();
  const details = useSearchOverlay('objective');
  const shown = data?.items.find((item) => item.id === details.value);
  return (
    <Page title={GOALS.title} actions={<Button variant="primary" data-tour="goals.primary" onPress={create}>{GOALS.create}</Button>}>
      <CardGrid columns={3} as="list" tour="goals.list">
        {data?.items.map((objective) => (
          // a real link: it opens in a new tab too, and the router turns it into a push, which the hook handles
          <Card key={objective.id} as="li" variant="interactive" heading={objective.title} href={`/goals?objective=${objective.id}`}>…</Card>
        ))}
      </CardGrid>
      <Drawer
        title={shown?.title ?? GOALS.details.title}       // the list already has the title: no wait to name the drawer
        isOpen={details.value !== undefined}
        onOpenChange={details.onOpenChange}
      >
        {details.value === undefined ? null : <ObjectiveDetails id={details.value} />}
      </Drawer>
    </Page>
  );
}

/** The drawer's own read: `useQuery`, the one place it is allowed, because the drawer is not the page's main read. */
function ObjectiveDetails({ id }: { id: string }): ReactNode {
  const { api } = useWorkspace();
  const read = useQuery(objectiveQuery(api, id));            // the same queryOptions a full page for it would use
  if (read.isError) {
    return (
      <InlineMessage variant="error" actions={<Button size="sm" onPress={() => void read.refetch()}>{GOALS.tryAgain}</Button>}>
        {GOALS.details.failed}
      </InlineMessage>
    );
  }
  // loading: the same rows as the loaded view, a SkeletonBar where each value will be, so nothing moves on arrival
  const objective = read.data;
  return (
    <SummaryList
      items={[
        { term: GOALS.details.owner, value: objective ? objective.owner.displayName : <SkeletonBar width="40%" /> },
        { term: GOALS.details.due, value: objective ? formatDate(objective.dueOn) : <SkeletonBar width="30%" /> },
      ]}
    />
  );
}
```

- An id that names nothing (deleted, or not the person's to see) is the read's 404: show `GOALS.details.missing` in the drawer, not an error page.
- To open the drawer from code (after creating a record, say), call `details.open(id)`.
- A write in the drawer is section 3's `useWrite`: it reads the page's list again and leaves the drawer open; close it in `onDone` if the write ends the task.

**Create or edit in a Drawer.**

```tsx
const [open, setOpen] = useState(false);
const save = useWrite(createObjective, {
  onDone: () => {
    setOpen(false);
    toast.success(GOALS.created);
  },
});
<Drawer
  title={GOALS.create}
  isOpen={open}
  onOpenChange={setOpen}
  isDismissable={!save.isPending}
  isKeyboardDismissDisabled={save.isPending}
  footer={
    <>
      <Button slot="close">{GOALS.cancel}</Button>
      <Button variant="primary" isPending={save.isPending} pendingLabel={GOALS.creating} onPress={() => save.mutate(values)}>
        {GOALS.create}
      </Button>
    </>
  }
>
  <TextField label={GOALS.fields.title} value={values.title} onChange={setTitle} isRequired autoFocus />
  {writeMessage(save.error) ? <InlineMessage variant="error" live>{writeMessage(save.error)}</InlineMessage> : null}
</Drawer>
```

**Confirm in a Dialog.** The least destructive button first, with `autoFocus`; the action named by what it does.

```tsx
<Dialog
  variant="confirm"
  title={GOALS.archive.title(objective.title)}               // the question: "Archive Grow renewals?"
  description={GOALS.archive.body}                          // what happens, and what can't be undone
  isOpen={confirming}
  onOpenChange={setConfirming}
  isKeyboardDismissDisabled={archive.isPending}
  actions={
    <>
      <Button slot="close" autoFocus>{GOALS.archive.keep}</Button>
      <Button variant="danger" isPending={archive.isPending} pendingLabel={GOALS.archive.archiving} onPress={() => archive.mutate(objective.id)}>
        {GOALS.archive.confirm}
      </Button>
    </>
  }
/>
```

## 11. Feedback after a write

Rule 26: every write ends with a visible result.

```ts
import { toast } from '@pms/ui';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
```

| Result | Show |
|---|---|
| Success | `toast.success(GOALS.saved)` in `onDone`, after the data has been read again. Past tense, names the thing: "Objective created", "Feedback request sent to 3 people" |
| Success with a next step (rule 27) | `toast.success(title, { description: 'Your manager is asked to approve it.' })` |
| A refused write (400, 403, 409, 422) | `writeMessage(save.error)` in an `InlineMessage variant="error" live` beside the submit button, and each of `invalidFields(save.error)` as its field's `errorMessage`. Never a toast: the message stays where the person is looking, and what they typed stays |
| No answer, paused, read-only, signed out | Nothing: the shell's notice bar says it, and `writeMessage` returns null |

- `toast` needs no provider: the shell mounts the one `ToastRegion`. Call it from any component or callback.
- `toast.info` for something that happened that was not the person's own write. `toast.error` only for a failure with no field or form to put it beside (a background action from a row's menu).
- A toast stays 5 seconds (`TOAST_DURATION_MS`), at most 3 show at once, and each is read out once by the announcer. Hovering one holds it.
- Never toast a read, and never toast what the screen already shows changing in place.

## 12. Motion

Rules 21 to 25. The kit's components already move as they should (overlays, toasts, progress fills, chart entrances, the pending spinner). A screen adds motion only with these utilities, which are global class names (not CSS modules) and are already loaded with the kit:

| Utility | Use it for |
|---|---|
| `className="motion-rise"` or `data-motion="rise"` | A region that has just loaded or been added: cards, list rows, a section revealed after a choice |
| `motion-fade` / `data-motion="fade"` | Something that appears in place, such as a result replacing a placeholder |
| `motion-drop` / `data-motion="drop"` | What arrives from the top edge. The toast uses it; a screen rarely needs it |
| `motion-press` / `data-motion="press"` | An interactive card: a 1 px lift on hover, a small give when pressed |
| `style={{ '--index': i } as CSSProperties}` with a rise or fade | A stagger: 20 ms a row, capped at the sixth row, so a whole list has landed in 300 ms |

```tsx
// Card takes a className but no style, so the stagger goes on the list item that holds it
<CardGrid columns={3} as="list">
  {items.map((item, i) => (
    <li key={item.id} className="motion-rise" style={{ '--index': i } as CSSProperties}>
      <Card variant="interactive" heading={item.title} href={`/goals?objective=${item.id}`} className="motion-press">…</Card>
    </li>
  ))}
</CardGrid>
```

- Entrances run once, when the element is added. Do not animate a list on every re-read of its data: key the rows by id so a re-read keeps them.
- Only transform and opacity move, for `--motion-*` durations only. Never animate width, height, top or margin, never write a `transition` of your own on layout properties, and never add an animation that loops.
- Under `prefers-reduced-motion` the tokens are 0 ms and nothing moves. Nothing to do: never write your own media query for it.
- A page change already cross-fades (section 8a). Do not add an entrance to a whole page.

## 13. Charts and numbers

Rules 7 to 11. A headline figure is never alone: it carries a comparison, and opens what is behind it.

```ts
import { BarChart, Card, CountUp, Delta, Donut, Sparkline, StatTile, Tooltip } from '@pms/ui';
```

```tsx
<CardGrid columns={4} dense>
  <StatTile
    label={HOME.tiles.onTrack}
    value={12}
    countUp                                                        // counts up from 0 on first paint; numbers only
    unit={HOME.tiles.ofTotal(20)}                                   // "of 20"
    helper={<Delta value={3} period={HOME.tiles.sinceLastMonth} />} // "+3 since last month", good when up
  />
  <StatTile label={HOME.tiles.overdue} value={2} countUp helper={<Delta value={-1} goodDirection="down" period={HOME.tiles.sinceLastWeek} />} />
  <StatTile label={HOME.tiles.average} value={78} countUp={{ maximumFractionDigits: 0 }} unit="%" helper={HOME.tiles.noEarlier} />
</CardGrid>
```

| Figure | Use | Notes |
|---|---|---|
| A number with a label | `StatTile` | `countUp` (true, or Intl options) animates a numeric `value` once. `helper` always: a `Delta`, or "No earlier period" in words. `loading` keeps its geometry. `surface="none"` inside a `Card` |
| A change | `Delta value unit? period? goodDirection?` | Sign, word and tone from `goodDirection` (`up` default, `down` for overdue counts, `none` when neither is good). `unit="%"` sits against the number |
| A number that changes in text | `CountUp value format?` | In a fixed box, so the text around it never moves |
| A trend | `Sparkline values label summary? tone?` | 4:1, 128 px wide. `label` names it; the summary in words is generated if you leave it out. Beside a tile: a `Card` holding a `StatTile surface="none"` and the sparkline |
| Comparing groups, or parts of a whole | `BarChart label data variant?` | `data` is `{ label, value, valueText?, tone? }[]`. `variant="stacked"` for parts of one total, with a legend that carries every figure. Give `emptyText` |
| One share of a whole | `Donut value label valueText? caption? size?` | `value` 0 to 100. Never a pie chart |
| A short explanation of a control or a clipped figure | `Tooltip content` around a kit `Button` or `Link` | `focusable` for plain text, so a keyboard can reach it. Never put the only copy of a figure in a tooltip |

- Every figure is a link to what it counts (rule 11): an interactive `Card` with `href`, or a `Link` beside the figure, to the list filtered in its query string.
- Percentages are whole numbers; counts and money use the Indian format (the kit's default locale, `en-IN`); dates through `spa/format.ts`.
- Colour is never the only signal: every tone has a word.
- A chart that loads with its page needs no skeleton of its own: it is in the loader's data. One that loads later (a drawer) gets a box of its final size with `SkeletonBar`s, as in section 10.

## 14. Tour landmarks

The guided tours (`shared/tour`, offered on a first sign-in and from the person menu) point at three landmarks on each area's main page. Set all three, even on a page that is still a stub, or the tour falls back to the navigation link:

| Attribute | On |
|---|---|
| `data-tour="<area>.primary"` | The page's one primary action (the `Button` in `Page`'s `actions`) |
| `data-tour="<area>.views"` | Its tabs or toolbar: the control that switches what the list shows |
| `data-tour="<area>.list"` | Its main list, board or grid |

`<area>` is the area's folder name: `home`, `goals`, `targets`, `one-on-ones`, `feedback`, `reviews`, `insights`, `people`.

```tsx
<Page title={GOALS.title} actions={<Button variant="primary" data-tour="goals.primary" onPress={create}>{GOALS.create}</Button>}>
  <div data-tour="goals.views">
    <Tabs … />
  </div>
  <Section title={GOALS.mine} tour="goals.list">…</Section>
</Page>
```

- A kit `Button` passes `data-tour` to its element. `Section` and `CardGrid` take a `tour` prop. Other kit components (`Tabs`, `Toolbar`, `DataTable`, `Tree`) don't pass data attributes: wrap them in a plain `<div data-tour="…">` with nothing else in it.
- The landmark must be on screen when the page is: on the empty state too (put `.primary` on the empty state's action when the page has no header action, as home does), and not only for admins. A landmark that is missing for 2 seconds is skipped.
- Below 1024 px the sidebar is not in the page (it opens as a panel from the top bar's Menu button), so a step whose landmark is not on screen falls back to the Menu button, marked `data-tour="shell.menu"`. The person control is marked `data-tour="shell.person"` in either place.
- Which step points where, and the words, are in `shared/tour/tours.ts` and `copy.ts`; ask the lead before changing them.

## 15. View-only mode

While an admin views the app as someone (API-347), the whole session is that person's, the server refuses every write with 403, and the shell shows the bar that says so, with the time left and Exit. A screen hides or disables what can only fail:

```ts
import { useViewOnly, useViewingAs, viewOnlyProps } from '../../shared/viewAs/index.ts';
```

```tsx
const viewOnly = useViewOnly();                 // true while an admin views as someone
<Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={create}>{GOALS.create}</Button>
```

- `viewOnlyProps(viewOnly)` disables a kit `Button` and points its description at the bar's visible "view only" words, so a keyboard or screen-reader user hears why. Use it on every write button, including those in menus' and drawers' footers.
- Hide, rather than disable, only what makes no sense at all while viewing (the admin's own settings, an "Add people" call to action). Never hide data: the point is to see what the person sees.
- `useViewingAs()` gives the admin behind the page (`displayName`, `startedAt`, `expiresAt`), or null.
- Forms that autosave (`FormShell`) must not save while view-only: render the page read-only (the saved text in `PlainText`, no `FormShell`).
- No tour is offered and the person menu shows no tour while viewing; nothing for an area to do.

**Starting a viewing (people module).** `ViewAsButton` (`shared/viewAs`) asks for a reason (5 to 300 characters) in a dialog, starts the viewing, and loads the app afresh at Home as that person. Put it on a person's row menu or their details drawer:

```tsx
import { ViewAsButton } from '../../shared/viewAs/index.ts';
<ViewAsButton person={{ id: person.id, displayName: person.displayName }} variant="quiet" />
```

- `person` is who to view as; `variant` is `secondary` (default) or `quiet` (in a row).
- It renders nothing for someone who is not an admin, for the admin's own row, and while already viewing. That is known at first paint, so it never appears later and needs no reserved space.
- A reason too short or too long is the field's own error. The server refuses a person who has left or is suspended, and the dialog says so inline.

**On the server** (docs/dev/workspace.md): `ctx.viewAs` is set and `ctx.actor` is the viewed person. A handler never returns a private one-on-one note or the viewed person's own 360 answers (what they wrote about others, or drafted) while `isViewOnly(ctx)`. Writes are refused before any handler runs.
