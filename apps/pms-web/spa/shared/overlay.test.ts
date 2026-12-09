// @vitest-environment happy-dom
// useSearchOverlay under the real signed-in shell and the app's router options: a Drawer tied to `?item=`. The URL
// opens it, Back closes it, its own close leaves no extra history entry, other keys stay, and the list is not read again.
import { Button, Drawer } from '@pms/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRoute, createRouter } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { createQueryClient } from '../queryClient.ts';
import { ROUTER_OPTIONS } from '../router.tsx';
import { rootRoute, signedInLayout } from '../routing/shell.tsx';
import { signedIn } from '../testing/fakeWorker.ts';
import { useSearchOverlay } from './overlay.ts';

afterEach(() => cleanup());

let reads = 0;

function ListPage(): ReactNode {
  const item = useSearchOverlay('item');
  return h(
    'div',
    null,
    h('h1', null, 'Things'),
    h(Button, { onPress: () => item.open('a'), children: 'Open thing A' }),
    h(Drawer, { title: `Thing ${item.value ?? ''}`, isOpen: item.value !== undefined, onOpenChange: item.onOpenChange, children: 'Details' }),
  );
}

const listRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/things',
  // every key set, as the doc's validateSearch does
  validateSearch: (search: Record<string, unknown>): { item?: string | undefined; view?: string | undefined } => ({
    item: typeof search.item === 'string' ? search.item : undefined,
    view: typeof search.view === 'string' ? search.view : undefined,
  }),
  loader: {
    handler: () => {
      reads += 1;
      return reads;
    },
    staleReloadMode: 'blocking',
  },
  component: ListPage,
});

async function openAt(path: string) {
  reads = 0;
  const worker = signedIn();
  const queryClient = createQueryClient();
  const router = createRouter({
    ...ROUTER_OPTIONS,
    routeTree: rootRoute.addChildren([signedInLayout.addChildren([listRoute])]),
    context: { queryClient, api: worker.api, system: worker.system },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(h(QueryClientProvider, { client: queryClient, children: h(RouterProvider, { router: router as never }) }));
  await screen.findByRole('heading', { level: 1, name: 'Things' });
  return router;
}

const drawer = () => screen.queryByRole('dialog', { name: 'Thing a' });

describe('useSearchOverlay', () => {
  it('opens from the list with a new entry, keeps the other keys, and does not read the list again', async () => {
    const router = await openAt('/things?view=team');
    fireEvent.click(screen.getByRole('button', { name: 'Open thing A' }));
    await waitFor(() => expect(drawer()).toBeTruthy());
    expect(router.state.location.search).toEqual({ item: 'a', view: 'team' });
    expect(reads).toBe(1);
  });

  it('closes on Back', async () => {
    const router = await openAt('/things');
    fireEvent.click(screen.getByRole('button', { name: 'Open thing A' }));
    await waitFor(() => expect(drawer()).toBeTruthy());
    await act(async () => router.history.back());
    await waitFor(() => expect(drawer()).toBeNull());
    expect(router.state.location.href).toBe('/things');
  });

  it('closes by Escape back to the entry it was opened from, leaving no extra one', async () => {
    const router = await openAt('/things');
    fireEvent.click(screen.getByRole('button', { name: 'Open thing A' }));
    await waitFor(() => expect(drawer()).toBeTruthy());
    expect(router.history.location.state.__TSR_index).toBe(1);
    fireEvent.keyDown(drawer() as HTMLElement, { key: 'Escape' });
    await waitFor(() => expect(drawer()).toBeNull());
    expect(router.state.location.href).toBe('/things');
    expect(router.history.location.state.__TSR_index).toBe(0); // back on the first entry, not a second copy of it
    expect(reads).toBe(1);
  });

  it('treats a link to the key like open, so closing it is Back', async () => {
    const router = await openAt('/things');
    await act(async () => router.navigate({ to: '/things', search: { item: 'a' } } as never));
    await waitFor(() => expect(drawer()).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(drawer()).toBeNull());
    expect(router.history.location.state.__TSR_index).toBe(0);
  });

  it('opens straight from the URL, and closes to the same page without the key', async () => {
    const router = await openAt('/things?item=a&view=team');
    await waitFor(() => expect(drawer()).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(drawer()).toBeNull());
    expect(router.state.location.search).toEqual({ view: 'team' });
    // opened again from the page, it closes by Back once more
    fireEvent.click(screen.getByRole('button', { name: 'Open thing A' }));
    await waitFor(() => expect(drawer()).toBeTruthy());
    fireEvent.keyDown(drawer() as HTMLElement, { key: 'Escape' });
    await waitFor(() => expect(drawer()).toBeNull());
    expect(router.state.location.search).toEqual({ view: 'team' });
    expect(router.history.location.state.__TSR_index).toBe(0);
  });
});
