// @vitest-environment happy-dom
// The workspace's read and write helpers (docs/dev/workspace-ui.md) on a page of their own under the signed-in shell:
// a loader on `loadQuery`, a button on `useWrite`, and a fake Worker that keeps what the write added.
import { type Endpoint } from '@pms/contracts/api';
import { QueryClientProvider, queryOptions } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRoute, createRouter } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, type ApiClient } from '../apiClient.ts';
import { createQueryClient } from '../queryClient.ts';
import { markStaleOnWrites } from '../routing/keptFresh.ts';
import { rootRoute, signedInLayout } from '../routing/shell.tsx';
import { type Answer, apiError, on, signedIn } from '../testing/fakeWorker.ts';
import { PAGE_STATES } from './copy.ts';
import { KEPT_FRESH_MS, type Loaded, loadQuery } from './load.ts';
import { invalidFields, useWrite, writeMessage } from './write.ts';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const Things = z.strictObject({ items: z.array(z.string()) });
const THINGS = {
  list: { id: 'API-998', method: 'GET', path: '/api/v1/probe/things', response: Things },
  one: { id: 'API-997', method: 'GET', path: '/api/v1/probe/things/:id', params: z.strictObject({ id: z.string() }), response: z.strictObject({ name: z.string() }) },
  add: { id: 'API-999', method: 'POST', path: '/api/v1/probe/things', body: z.strictObject({ name: z.string().min(1) }), response: Things },
} as const satisfies Record<string, Endpoint>;

const thingsQuery = (api: ApiClient) =>
  queryOptions({ queryKey: ['probe', 'things'] as const, queryFn: async ({ signal }) => (await api.request(THINGS.list, { signal })).data });

let done: string[] = [];
let reads = (): number => 0;

function Probe(): ReactNode {
  // typed by hand: the route isn't in the app's registered tree, which is where the router's hooks look types up
  const { data } = probeRoute.useLoaderData() as Loaded<z.infer<typeof Things>>;
  const add = useWrite(
    (api, name: string, idempotencyKey) => api.request(THINGS.add, { body: { name }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: [['other']], onDone: (data, name) => void done.push(`${name}: ${data.items.length} answered, ${reads()} reads`) },
  );
  return h(
    'div',
    null,
    h('h1', null, 'Probe'),
    h('ul', null, ...(data?.items ?? []).map((item) => h('li', { key: item }, item))),
    h('button', { onClick: () => add.mutate('second') }, add.isPending ? 'Adding…' : 'Add'),
    h('p', { 'data-testid': 'message' }, writeMessage(add.error) ?? ''),
    h('p', { 'data-testid': 'fields' }, invalidFields(add.error).join(',')),
  );
}

// as docs/dev/workspace-ui.md has every workspace route: a blocking loader and a skeleton
const probeRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/probe',
  loader: { handler: ({ context }) => loadQuery(context.queryClient, thingsQuery(context.api)), staleReloadMode: 'blocking' },
  pendingComponent: () => h('p', { 'aria-busy': true }, 'A skeleton'),
  component: Probe,
});
const routeTree = rootRoute.addChildren([signedInLayout.addChildren([probeRoute])]);

async function openProbe(answers: Record<string, Answer>) {
  done = [];
  const worker = signedIn({}, answers);
  reads = () => worker.calls.filter((call) => call === 'GET /api/v1/probe/things').length;
  const queryClient = createQueryClient();
  const history = createMemoryHistory({ initialEntries: ['/probe'] });
  const router = createRouter({
    routeTree,
    context: { queryClient, api: markStaleOnWrites(worker.api, queryClient), system: worker.system },
    history,
    defaultPendingMs: 50, // the app's is 300: short here, so a slow reload would show the skeleton if anything did
    defaultPendingMinMs: 0,
  });
  render(h(QueryClientProvider, { client: queryClient, children: h(RouterProvider, { router: router as never }) }));
  await screen.findByRole('heading', { level: 1, name: 'Probe' });
  return { worker, queryClient };
}

const listed = () => [...document.querySelectorAll('main li')].map((item) => item.textContent);

describe('useWrite', () => {
  it("sends one write with a new Idempotency-Key, then reads the page's data again before it is done", async () => {
    const items = ['first'];
    const { worker, queryClient } = await openProbe({
      ...on(THINGS.list, () => ({ items: [...items] })),
      ...on(THINGS.add, ({ body }) => {
        items.push(body.name);
        return { items: [...items] };
      }),
    });
    queryClient.setQueryData(['other', 1], 'kept by another page');
    expect(listed()).toEqual(['first']);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Add' })));
    expect(await screen.findByRole('button', { name: 'Adding…' })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy());
    expect(listed()).toEqual(['first', 'second']);
    expect(done).toEqual(['second: 2 answered, 2 reads']); // the page's data had been read again when onDone ran
    // the shell's tour host reads the person's preferences once a page load (shared/tour): not the page's own
    const pageCalls = worker.calls.filter((call) => call !== 'GET /api/v1/org/prefs');
    expect(pageCalls).toEqual(['GET /api/v1/session', 'GET /api/v1/probe/things', 'POST /api/v1/probe/things', 'GET /api/v1/probe/things']);
    const sent = worker.requests.find((request) => request.init.method === 'POST');
    expect(new Headers(sent?.init.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(queryClient.getQueryState(['other', 1])?.isInvalidated).toBe(true);
  });

  it("gives a refused write's sentence and fields to the form, and reads nothing again", async () => {
    const { worker } = await openProbe({
      ...on(THINGS.list, () => ({ items: ['first'] })),
      ...on(THINGS.add, () => apiError('VALIDATION_FAILED', 400, { fields: ['name'] })),
    });
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Add' })));
    await waitFor(() => expect(screen.getByTestId('message').textContent).toBe('A message.'));
    expect(screen.getByTestId('fields').textContent).toBe('name');
    expect(worker.calls.filter((call) => call === 'GET /api/v1/probe/things')).toHaveLength(1);
    expect(done).toEqual([]);
  });

  it("shows the route's skeleton for a slow first load, which is what the next test looks for and must not find", async () => {
    void openProbe({ ...on(THINGS.list, () => new Promise<never>(() => {})) }).catch(() => {});
    expect((await screen.findByText('A skeleton')).getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('heading', { level: 1, name: 'Probe' })).toBeNull();
  });

  it('keeps the page, and whatever it has open, on screen while a slow read comes back: no skeleton takes its place', async () => {
    const items = ['first'];
    let slow = false;
    await openProbe({
      ...on(THINGS.list, async () => {
        if (slow) await new Promise((resolve) => setTimeout(resolve, 200));
        return { items: [...items] };
      }),
      ...on(THINGS.add, ({ body }) => {
        items.push(body.name);
        return { items: [...items] };
      }),
    });
    const page = screen.getByRole('heading', { level: 1, name: 'Probe' });
    slow = true;

    const seen = new Set<string>();
    const observer = new MutationObserver(() => {
      if (document.querySelector('[aria-busy]')) seen.add('skeleton');
      if (!page.isConnected) seen.add('unmounted');
    });
    observer.observe(document.body, { childList: true, subtree: true });
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Add' })));
    await waitFor(() => expect(listed()).toEqual(['first', 'second']));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy());
    observer.disconnect();
    expect([...seen]).toEqual([]);
    expect(page.isConnected).toBe(true);
  });
});

describe('writeMessage and invalidFields', () => {
  const error = (kind: ApiError['kind'], message: string | null = null, details: unknown = null) =>
    new ApiError(kind, 'A_CODE', 400, null, details, message);

  it('says nothing where the shell already says it, and never shows a raw error', () => {
    expect(writeMessage(null)).toBeNull();
    for (const kind of ['unreachable', 'paused', 'read-only', 'maintenance', 'unauthenticated', 'session-ended', 'step-up'] as const) {
      expect(writeMessage(error(kind)), kind).toBeNull();
    }
    expect(writeMessage(error('rejected', 'Give the objective a title.'))).toBe('Give the objective a title.');
    expect(writeMessage(error('rejected'))).toBe(PAGE_STATES.notSaved);
    expect(writeMessage(error('contract'), "The objective couldn't be saved.")).toBe("The objective couldn't be saved.");
    expect(writeMessage(new TypeError('x'))).toBe(PAGE_STATES.notSaved);
  });

  it("reads the refusal's fields as a list or as a map, and anything else as none", () => {
    expect(invalidFields(error('rejected', null, { fields: ['title', 'keyResults.0.target'] }))).toEqual(['title', 'keyResults.0.target']);
    expect(invalidFields(error('rejected', null, { fields: { title: 'Required' } }))).toEqual(['title']);
    expect(invalidFields(error('rejected', null, { guard: 'window' }))).toEqual([]);
    expect(invalidFields(error('unreachable', null, { fields: ['title'] }))).toEqual([]);
    expect(invalidFields(undefined)).toEqual([]);
  });
});

describe('loadQuery', () => {
  const one = (api: ApiClient, id: string) =>
    queryOptions({ queryKey: ['probe', 'thing', id] as const, queryFn: async ({ signal }) => (await api.request(THINGS.one, { params: { id }, signal })).data });

  it('answers the data, then the last data marked out of date when a later read fails, and null when there is none', async () => {
    let up = true;
    const { api } = signedIn({}, on(THINGS.one, ({ params }) => (up ? { name: `thing ${params.id}` } : apiError('INTERNAL', 500))));
    const queryClient = createQueryClient();
    expect(await loadQuery(queryClient, one(api, 'a'))).toEqual({ data: { name: 'thing a' }, outOfDate: false });
    up = false;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + KEPT_FRESH_MS + 1); // a minute on: what was read is no longer fresh, so the read is made, and fails
    expect(await loadQuery(queryClient, one(api, 'a'))).toEqual({ data: { name: 'thing a' }, outOfDate: true });
    expect(await loadQuery(queryClient, one(api, 'b'))).toEqual({ data: null, outOfDate: false });
  });

  it('serves what this visit read in the last minute without reading again, and reads again once it is older', async () => {
    let reads = 0;
    const { api } = signedIn({}, on(THINGS.one, ({ params }) => ((reads += 1), { name: `thing ${params.id} (read ${reads})` })));
    const queryClient = createQueryClient();
    expect(await loadQuery(queryClient, one(api, 'a'))).toEqual({ data: { name: 'thing a (read 1)' }, outOfDate: false });
    expect(await loadQuery(queryClient, one(api, 'a'))).toEqual({ data: { name: 'thing a (read 1)' }, outOfDate: false });
    expect(reads).toBe(1);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + KEPT_FRESH_MS + 1);
    expect((await loadQuery(queryClient, one(api, 'a'))).data).toEqual({ name: 'thing a (read 2)' });
  });

  it('marks every kept read stale after any write through the client, kept-for-good reads excepted', async () => {
    let reads = 0;
    const { api: raw } = signedIn({}, { ...on(THINGS.one, ({ params }) => ((reads += 1), { name: `thing ${params.id} (read ${reads})` })), ...on(THINGS.add, () => ({ items: [] })), ...on(THINGS.list, () => ({ items: [] })) });
    const queryClient = createQueryClient();
    const api = markStaleOnWrites(raw, queryClient);
    await queryClient.fetchQuery({ queryKey: ['kept'], queryFn: () => 'for good', staleTime: Infinity });
    await loadQuery(queryClient, one(api, 'a'));
    await api.request(THINGS.list);
    expect(queryClient.getQueryState(['probe', 'thing', 'a'])?.isInvalidated).toBe(false); // a read is not a write
    await api.request(THINGS.add, { body: { name: 'x' }, idempotencyKey: 'a-key' });
    expect(queryClient.getQueryState(['probe', 'thing', 'a'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['kept'])?.isInvalidated).toBe(false);
    expect((await loadQuery(queryClient, one(api, 'a'))).data).toEqual({ name: 'thing a (read 2)' }); // read again on the next arrival
  });

  it('turns a missing or forbidden thing into "Page not found" only for a read by id that asks for it', async () => {
    const { api } = signedIn({}, on(THINGS.one, ({ params }) => apiError(params.id === 'hidden' ? 'FORBIDDEN' : 'NOT_FOUND', params.id === 'hidden' ? 403 : 404)));
    const queryClient = createQueryClient();
    expect(await loadQuery(queryClient, one(api, 'gone'))).toEqual({ data: null, outOfDate: false });
    for (const id of ['gone', 'hidden']) {
      await expect(loadQuery(queryClient, one(api, id), { missing: 'page' })).rejects.toMatchObject({ isNotFound: true });
    }
  });

  it('lets anything that is not an API failure through, as the bug it is', async () => {
    const broken = queryOptions({ queryKey: ['probe', 'broken'] as const, queryFn: () => Promise.reject(new RangeError('a bug')) });
    await expect(loadQuery(createQueryClient(), broken)).rejects.toBeInstanceOf(RangeError);
  });
});
