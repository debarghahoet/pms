// @vitest-environment happy-dom
import { useQueryClient } from '@tanstack/react-query';
import { Outlet, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { Link, useLocale } from 'react-aria-components';
import { afterEach, describe, expect, it } from 'vitest';
import { unmountAnnouncer } from '../../../packages/ui/src/LiveAnnouncer/LiveAnnouncer.tsx';
import { App } from './App.tsx';
import { createQueryClient } from './queryClient.ts';

afterEach(() => {
  cleanup();
  unmountAnnouncer();
});

function Home() {
  const { locale } = useLocale();
  const client = useQueryClient();
  return h('main', null, h('h1', null, 'Home'), h('p', null, `locale ${locale}`), h('p', null, client ? 'query client' : ''), h(Link, { href: '/next' }, 'Next'));
}
function Next() {
  return h('main', null, h('h1', null, 'Next'));
}

function setup() {
  const root = createRootRoute({ component: Outlet });
  const routeTree = root.addChildren([
    createRoute({ getParentRoute: () => root, path: '/', component: Home }),
    createRoute({ getParentRoute: () => root, path: '/next', component: Next }),
  ]);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) });
  const queryClient = createQueryClient();
  render(h(App, { router, queryClient }));
  return { router };
}

describe('App providers (08 §2.6)', () => {
  it('gives every page the en-IN locale and the query client', async () => {
    setup();
    expect(await screen.findByText('locale en-IN')).toBeTruthy();
    expect(screen.getByText('query client')).toBeTruthy();
  });

  it('mounts the live regions once, for every announcement (CMP-19)', async () => {
    setup();
    await screen.findByText('Home');
    expect(document.querySelectorAll('[data-component="live-announcer"]')).toHaveLength(1);
  });

  it("navigates React Aria's links inside the app, without loading a new page", async () => {
    const { router } = setup();
    const link = await screen.findByRole('link', { name: 'Next' });
    expect(link.getAttribute('href')).toBe('/next');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    await act(async () => {
      fireEvent(link, click);
    });
    expect(click.defaultPrevented).toBe(true); // the browser's own navigation never starts
    expect(await screen.findByRole('heading', { name: 'Next' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/next');
  });
});
