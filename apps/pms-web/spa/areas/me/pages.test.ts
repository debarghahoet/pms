// @vitest-environment happy-dom
// The address /me: a page in the kit's frame (one h1, an empty state under it as an h2) that points to Home.
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { signedIn } from '../../testing/fakeWorker.ts';
import { ME } from './copy.ts';

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
});

describe('My performance', () => {
  it('has its one h1, a pointer to Home under an h2 and a link that goes there, with the page’s title on the tab', async () => {
    await openApp('/me', signedIn());
    await screen.findByRole('heading', { level: 2, name: ME.empty.title });
    expect([...document.querySelectorAll('main h1, main h2, main h3')].map((node) => node.tagName)).toEqual(['H1', 'H2']);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(ME.title);
    expect(screen.getByRole('link', { name: ME.empty.action }).getAttribute('href')).toBe('/home');
    expect(document.title).toBe(`${ME.title} · PMS`);
  });
});
