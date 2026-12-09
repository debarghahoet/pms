// @vitest-environment happy-dom
// The people picker (docs/dev/workspace-ui.md) on a page of its own under the signed-in shell, with a fake Worker
// answering API-341: it reads nothing until used, waits for a pause in the typing, shows its searching and empty
// states, hands back the chosen person's id and name, and leaves out whoever the form excludes.
import { WS_ORG_ENDPOINTS, type WsPerson } from '@pms/contracts/api';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRoute, createRouter } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h, type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import '../../../../packages/ui/src/testing/documentInstanceof.ts';
import { createQueryClient } from '../queryClient.ts';
import { rootRoute, signedInLayout } from '../routing/shell.tsx';
import { type Answer, apiError, on, signedIn, wsPerson } from '../testing/fakeWorker.ts';
import { PERSON_PICKER } from './copy.ts';
import { PersonPicker, type PickedPerson } from './PersonPicker.tsx';

afterEach(cleanup);

const PEOPLE: WsPerson[] = [
  wsPerson(11, 'Engineer A', { designation: 'Engineer', department: { id: '00000000-0000-4000-8000-0000000000d1', name: 'Tech' } }),
  wsPerson(12, 'Engineer B'),
  wsPerson(13, 'Designer C', { designation: 'Designer' }),
];

let chosen: Array<PickedPerson | null> = [];
let excluded: readonly string[] = [];

function Probe(): ReactNode {
  const [value, setValue] = useState<PickedPerson | null>(null);
  return h(
    'div',
    null,
    h('h1', null, 'Probe'),
    h(PersonPicker, {
      label: 'Owner',
      value,
      excludeIds: excluded,
      onChange: (person) => {
        chosen.push(person);
        setValue(person);
      },
    }),
  );
}

const probeRoute = createRoute({ getParentRoute: () => signedInLayout, path: '/probe', component: Probe });
const routeTree = rootRoute.addChildren([signedInLayout.addChildren([probeRoute])]);

async function openProbe(answers: Record<string, Answer>, exclude: readonly string[] = []) {
  chosen = [];
  excluded = exclude;
  const worker = signedIn({}, answers);
  const queryClient = createQueryClient();
  const router = createRouter({ routeTree, context: { queryClient, api: worker.api, system: worker.system }, history: createMemoryHistory({ initialEntries: ['/probe'] }) });
  render(h(QueryClientProvider, { client: queryClient, children: h(RouterProvider, { router: router as never }) }));
  await screen.findByRole('heading', { level: 1, name: 'Probe' });
  return { worker, search: () => worker.calls.filter((call) => call.startsWith('GET /api/v1/org/people')) };
}

/** A fake API-341: the people whose name starts a word with the text, as the server matches. */
const directory = (seen: string[] = []) =>
  on(WS_ORG_ENDPOINTS['API-341'], ({ query }) => {
    const q = (query.q ?? '').toLowerCase();
    seen.push(q);
    return { items: PEOPLE.filter((p) => q === '' || p.displayName.toLowerCase().split(' ').some((w) => w.startsWith(q))) };
  });

const input = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Owner' });
const options = () => within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.getAttribute('aria-label') ?? o.textContent);

function type(text: string): void {
  act(() => input().focus());
  act(() => fireEvent.change(input(), { target: { value: text } }));
}

describe('PersonPicker', () => {
  it('is a labelled combobox that reads nothing until it is used, then lists the first people by name', async () => {
    const { search } = await openProbe(directory());
    expect(input().getAttribute('placeholder')).toBe(PERSON_PICKER.placeholder);
    expect(search()).toEqual([]);
    act(() => input().focus());
    await waitFor(() => expect(search()).toHaveLength(1));
    act(() => fireEvent.keyDown(input(), { key: 'ArrowDown' }));
    await waitFor(() => expect(options()).toHaveLength(3));
    // a second line for whoever has one
    expect(screen.getByRole('option', { name: 'Engineer A' }).textContent).toContain('Engineer · Tech');
  });

  it('waits for a pause in the typing, then searches once for what was typed', async () => {
    const seen: string[] = [];
    const { search } = await openProbe(directory(seen));
    act(() => input().focus());
    await waitFor(() => expect(search()).toHaveLength(1));
    type('d');
    type('de');
    type('des');
    expect(search()).toHaveLength(1); // nothing sent while the typing goes on
    await waitFor(() => expect(options()).toEqual(['Designer C' + 'Designer']), { timeout: 2000 });
    expect(seen).toEqual(['', 'des']);
  });

  it('hands back the chosen person: their id and name', async () => {
    await openProbe(directory());
    type('eng');
    await waitFor(() => expect(options()).toHaveLength(2), { timeout: 2000 });
    act(() => fireEvent.click(screen.getByRole('option', { name: 'Engineer B' })));
    expect(chosen).toEqual([{ id: PEOPLE[1]?.id, displayName: 'Engineer B' }]);
    expect(input().value).toBe('Engineer B');
  });

  it('never offers the people a form excludes', async () => {
    await openProbe(directory(), [PEOPLE[0]?.id ?? '']);
    act(() => input().focus());
    act(() => fireEvent.keyDown(input(), { key: 'ArrowDown' }));
    await waitFor(() => expect(options()).toEqual(['Engineer B', 'Designer C' + 'Designer']));
  });

  it('says so when nobody matches, and when the search could not be read', async () => {
    await openProbe(directory());
    type('zzz');
    expect(await screen.findByText(PERSON_PICKER.none, undefined, { timeout: 2000 })).toBeTruthy();
    cleanup();
    await openProbe({ 'GET /api/v1/org/people': () => apiError('INTERNAL', 500) });
    act(() => input().focus());
    act(() => fireEvent.keyDown(input(), { key: 'ArrowDown' }));
    expect(await screen.findByText(PERSON_PICKER.failed, undefined, { timeout: 3000 })).toBeTruthy();
  });

  it('shows its searching text while a search is on its way and the list is empty', async () => {
    await openProbe({ 'GET /api/v1/org/people': () => new Promise<Response>(() => {}) });
    act(() => input().focus());
    act(() => fireEvent.keyDown(input(), { key: 'ArrowDown' }));
    expect(await screen.findByText(PERSON_PICKER.searching)).toBeTruthy();
    expect(input().parentElement?.getAttribute('data-loading')).toBe('true');
  });
});
