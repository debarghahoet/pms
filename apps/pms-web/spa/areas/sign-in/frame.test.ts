// @vitest-environment happy-dom
// The look of the public pages: the outcome pages are a card on the tinted canvas; the sign-in page is the overview of
// the product, with no frame. Nothing the pages do changed: signIn.test.ts and personas.test.ts hold their controls.
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { signedOut } from '../../testing/fakeWorker.ts';
import { SIGNED_OUT_PAGE, SIGN_IN_PAGE } from './copy.ts';

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
});

/** A module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(name: string): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const path = decodeURIComponent(new URL(name, import.meta.url).pathname);
  const source = await fs.readFile(path.startsWith(root) ? path : `${root}${path}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('the outcome pages', () => {
  it('are a card alone, with one h1 and one button', async () => {
    await openApp('/signed-out', signedOut());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(SIGNED_OUT_PAGE.title);
    expect(document.querySelector('[data-component="landing-preview"]')).toBeNull();
    expect(within(document.querySelector('main') as HTMLElement).getAllByRole('button')).toHaveLength(1);
  });
});

describe('the sign-in page', () => {
  it("is named by one h1, \"Sign in\", with the headline beside the button and the product preview hidden from assistive technology", async () => {
    await openApp('/sign-in', signedOut());
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent).toBe(SIGN_IN_PAGE.title);
    expect(screen.getByText(SIGN_IN_PAGE.headline).tagName).toBe('P');
    const preview = document.querySelector('[data-component="landing-preview"]') as HTMLElement;
    expect(preview.getAttribute('aria-hidden')).toBe('true');
    expect(preview.hasAttribute('inert')).toBe(true);
    expect(preview.contains(h1)).toBe(false);
    expect(screen.getAllByRole('link', { name: 'PMS' })).toHaveLength(1); // the shell's mark; the preview has no link
  });
});

describe('the styles (tokens only)', () => {
  it('draw the preview from the card surface and tokens, with no image and no raw value', async () => {
    for (const name of ['./landing/preview.module.css', './landing/sections.module.css', './landing/hero.module.css', './frame.module.css']) {
      const source = await css(name);
      expect(source.trim().startsWith('@layer components {'), name).toBe(true);
      expect(source, name).not.toMatch(/url\(|:hover|@keyframes|transition|animation/);
      expect(source, name).not.toMatch(/font-weight:\s*(?!var\(--)\S/);
    }
  });

  it('shows the preview at every width (a compact one on a phone) and puts the two columns side by side from 1024 px', async () => {
    const preview = await css('./landing/preview.module.css');
    expect(preview).toMatch(/\.preview\s*{\s*display:\s*grid;/);
    expect(preview).not.toMatch(/\.preview\s*{[^}]*display:\s*none/);
    expect(await css('./landing/hero.module.css')).toMatch(/@media \(width >= 1024px\)\s*{[\s\S]*repeat\(12, minmax\(0, 1fr\)\)/);
  });
});
