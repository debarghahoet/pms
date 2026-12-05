// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h, createRef } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Link, NEW_TAB_SUFFIX } from './Link.tsx';

afterEach(cleanup);

const chevrons = (a: HTMLElement): (string | null)[] =>
  [...a.querySelectorAll('svg')].map((s) => s.getAttribute('data-direction'));

describe('Link (CMP-02)', () => {
  it('is a native link, inline and underlined by default, named by its text', () => {
    const ref = createRef<HTMLAnchorElement>();
    render(h('p', null, 'Read ', h(Link, { href: '/guide', ref, children: 'the check-in guide' }), ' first.'));
    const a = screen.getByRole('link', { name: 'the check-in guide' });
    expect(a.tagName).toBe('A');
    expect(a.getAttribute('href')).toBe('/guide');
    expect(ref.current).toBe(a);
    expect([a.dataset['component'], a.dataset['variant']]).toEqual(['link', 'inline']);
    expect(a.hasAttribute('target')).toBe(false);
    expect(chevrons(a)).toEqual([]);
  });

  it('opens an external link in a new tab, safely, and says so in its visible text and name (09 §8.5, UX-10)', () => {
    render(h(Link, { variant: 'external', href: 'https://example.org/evidence', children: 'Sprint review notes' }));
    const a = screen.getByRole('link', { name: `Sprint review notes${NEW_TAB_SUFFIX}` });
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a.textContent).toBe('Sprint review notes (opens in a new tab)');
  });

  it('leads a back link with a left chevron that is not part of its name', () => {
    render(h(Link, { variant: 'back', href: '/tasks', children: 'My tasks' }));
    const a = screen.getByRole('link', { name: 'My tasks' });
    expect(a.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(chevrons(a)).toEqual(['left']);
  });

  it('ends a "go to" link with a right chevron, and only when asked', () => {
    render(
      h('div', null,
        h(Link, { variant: 'standalone', href: '/visibility', goTo: true, children: 'Who sees what' }),
        h(Link, { variant: 'standalone', href: '/guide', children: 'Open the guide' }),
      ),
    );
    const go = screen.getByRole('link', { name: 'Who sees what' });
    expect(go.lastElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(chevrons(go)).toEqual(['right']);
    expect(chevrons(screen.getByRole('link', { name: 'Open the guide' }))).toEqual([]);
  });

  it('navigates inside the app through the RouterProvider, without a page load', () => {
    const navigate = vi.fn();
    render(h(RouterProvider, { navigate, children: h(Link, { variant: 'back', href: '/tasks', children: 'My tasks' }) }));
    act(() => fireEvent.click(screen.getByRole('link')));
    expect(navigate).toHaveBeenCalledWith('/tasks', undefined);
  });

  it('leaves an external link to the browser, even inside the app\'s router', () => {
    const navigate = vi.fn();
    const stay = (e: Event): void => e.preventDefault(); // after React Aria has decided: the test opens nothing
    document.addEventListener('click', stay);
    render(h(RouterProvider, { navigate, children: h(Link, { variant: 'external', href: 'https://example.org/guide', children: 'Guide' }) }));
    act(() => fireEvent.click(screen.getByRole('link')));
    document.removeEventListener('click', stay);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('types: only standalone links take a chevron, and external links are https', () => {
    // @ts-expect-error goTo is for standalone links
    h(Link, { href: '/guide', goTo: true, children: 'Guide' });
    // @ts-expect-error an external link is https (UX-10)
    h(Link, { variant: 'external', href: 'http://example.org', children: 'Guide' });
  });
});
