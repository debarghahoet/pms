// @vitest-environment happy-dom
// The look of the public pages: the card on the tinted canvas and, on the sign-in page only, the brand panel, which is
// decoration. Nothing the page does changed: signIn.test.ts and personas.test.ts hold its controls and words.
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { signedOut } from '../../testing/fakeWorker.ts';
import { BRAND_PANEL, SIGNED_OUT_PAGE, SIGN_IN_PAGE } from './copy.ts';

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
});

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./frame.module.css', import.meta.url).pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('the sign-in page', () => {
  it('has its one h1 and its sentence in the card, with the brand panel beside it, hidden from assistive technology', async () => {
    await openApp('/sign-in', signedOut());
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent).toBe(SIGN_IN_PAGE.title);
    expect(screen.getByText(SIGN_IN_PAGE.body)).toBeTruthy();
    const panel = document.querySelector('[aria-hidden="true"] p')?.closest('[aria-hidden="true"]') as HTMLElement;
    expect(panel.textContent).toContain(BRAND_PANEL.tagline);
    // the panel holds nothing to press or follow, so it adds no stop to the page
    expect(panel.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0);
    expect(panel.contains(h1)).toBe(false);
    expect(screen.queryAllByRole('list')).toHaveLength(0); // the panel's points are not in the accessibility tree
    expect(screen.getAllByRole('link', { name: 'PMS' })).toHaveLength(1);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
  });

  it('keeps the card as the only thing with a control, and every outcome page as a card alone', async () => {
    await openApp('/signed-out', signedOut());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(SIGNED_OUT_PAGE.title);
    expect(document.querySelector('[aria-hidden="true"] ul')).toBeNull(); // no brand panel
    expect(within(document.querySelector('main') as HTMLElement).getAllByRole('button')).toHaveLength(1);
  });
});

describe('the frame (tokens only)', () => {
  it('shows the brand panel from 1024 px and the card alone below it, drawn from the accent tokens with no image', async () => {
    const source = await css();
    expect(source.trim().startsWith('@layer components {')).toBe(true);
    expect(/\.panel\s*{\s*display:\s*none;\s*}/.test(source)).toBe(true);
    expect(source).toMatch(/@media \(width >= 1024px\)\s*{[\s\S]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
    expect(source).toMatch(/background-color:\s*var\(--color-accent\);/);
    expect(source).not.toMatch(/url\(|gradient/);
  });
});
