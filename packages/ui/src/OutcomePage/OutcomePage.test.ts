// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { OutcomePage } from './OutcomePage.tsx';

afterEach(cleanup);

/**
 * The module's source, read from disk: Vitest turns a CSS import into an empty module. Under happy-dom,
 * `import.meta.url` is a path from the project root, where Vitest runs.
 */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  return fs.readFile(`${root}${decodeURIComponent(new URL('./OutcomePage.module.css', import.meta.url).pathname)}`, 'utf8');
}

describe('OutcomePage (CMP-71)', () => {
  it('is the page: one h1 with the outcome, its sentences, then its actions', () => {
    render(
      h(OutcomePage, {
        title: 'Page not found',
        actions: h(Button, { children: 'Try again' }),
        children: 'It may have moved, or you may not have access.',
      }),
    );
    const root = document.querySelector('[data-component="outcome-page"]');
    const h1 = screen.getByRole('heading', { level: 1, name: 'Page not found' });
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByText('It may have moved, or you may not have access.').tagName).toBe('P');
    // reading order: title, sentences, actions
    expect([...(root?.querySelectorAll('h1, p, button') ?? [])].map((n) => n.tagName)).toEqual(['H1', 'P', 'BUTTON']);
    expect(h1.closest('[data-component="outcome-page"]')).toBe(root);
  });

  it("leaves <main> to AppShell, so a page has one main landmark in either shell", () => {
    render(h(OutcomePage, { title: 'Page not found', children: 'It may have moved, or you may not have access.' }));
    expect(document.querySelector('main')).toBeNull();
    expect(screen.queryByRole('main')).toBeNull();
  });

  it('lets script move focus to its h1, which stays out of the tab order (11 §15.2)', () => {
    render(h(OutcomePage, { title: 'Your access is paused', children: 'Contact HR.' }));
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.getAttribute('tabindex')).toBe('-1');
    h1.focus();
    expect(document.activeElement).toBe(h1);
  });

  it('renders no empty actions row when there are none', () => {
    render(h(OutcomePage, { title: 'You can sign in from your joining date', children: 'Your PMS access starts on your joining date.' }));
    const root = document.querySelector('[data-component="outcome-page"]');
    expect(root?.children).toHaveLength(1);
  });

  it('sets the title in the page-title style, at reading measure, inside the components layer', async () => {
    const source = (await css()).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source.trim().startsWith('@layer components {')).toBe(true);
    expect(source).toMatch(/\.root\s*{[^}]*max-inline-size:\s*var\(--layout-measure\);/);
    for (const part of ['family', '', 'weight', 'lh', 'tracking']) {
      const token = part ? `--text-page-title-${part}` : '--text-page-title';
      expect(source).toMatch(new RegExp(`\\.title\\s*{[^}]*var\\(${token}\\)`));
    }
  });
});
