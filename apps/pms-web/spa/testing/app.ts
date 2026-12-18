// Test support: the app as main.tsx starts it, on a memory history and a fake Worker (./fakeWorker.ts), and the
// queries its tests share. Tests that read what LiveAnnouncer says mount it in `beforeEach`.
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { createQueryClient } from '../queryClient.ts';
import { createAppRouter } from '../router.tsx';
import type { Product } from '../routing/product.ts';
import { type FakeWorker, signedIn } from './fakeWorker.ts';

// The announcer's test hooks aren't in @pms/ui's index; the module is the same one the app imports.
export { mountAnnouncer, unmountAnnouncer } from '../../../../packages/ui/src/LiveAnnouncer/LiveAnnouncer.tsx';

/** What LiveAnnouncer's polite region has said, oldest first. */
export const announced = (): Array<string | null> =>
  [...document.querySelectorAll('[data-politeness="polite"] > div')].map((node) => node.textContent);

/**
 * The page's `<h1>` once it shows; with a name, the `<h1>` of that name. A skeleton's title is on the screen from the first paint, over a
 * busy region: it is the page loading, not the page, so it is waited out.
 */
export const heading = (name?: string): Promise<HTMLElement> =>
  waitFor(
    () => {
      const found = screen.getAllByRole('heading', { level: 1, ...(name ? { name } : {}) });
      const page = found.find((h1) => h1.closest('[data-component="page"]')?.querySelector('[aria-busy="true"]') == null);
      if (page === undefined) throw new Error('the page is still a skeleton');
      return page;
    },
    { timeout: 3000 },
  );

/** The app's router at `path`, on a memory history and a fake Worker, rendered. */
export function mountApp(path: string, worker: FakeWorker, product?: Product) {
  const history = createMemoryHistory({ initialEntries: [path] });
  const queryClient = createQueryClient();
  const router = createAppRouter({ queryClient, api: worker.api, system: worker.system, history, ...(product === undefined ? {} : { product }) });
  render(h(QueryClientProvider, { client: queryClient, children: h(RouterProvider, { router }) }));
  return { router, history, queryClient, worker };
}

/** As `mountApp`, once the first page's `<h1>` shows. `go` navigates within the app and returns the next `<h1>`. */
export async function openApp(path: string, worker: FakeWorker = signedIn(), product?: Product) {
  const app = mountApp(path, worker, product);
  await heading();
  const go = async (href: string) => {
    await act(() => app.router.navigate({ href }));
    return heading();
  };
  return { ...app, go };
}
