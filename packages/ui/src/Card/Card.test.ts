// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Card } from './Card.tsx';

afterEach(cleanup);

const card = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="card"]')!;

describe('Card', () => {
  it('is a plain div at md padding with only a body when that is all it is given', () => {
    render(h(Card, null, 'Body text'));
    expect(card().tagName).toBe('DIV');
    expect(card().dataset['variant']).toBe('plain');
    expect(card().dataset['padding']).toBe('md');
    expect(card().children).toHaveLength(1);
    expect(card().textContent).toBe('Body text');
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('puts heading, description, actions, body and footer in reading order', () => {
    render(h(Card, {
      heading: 'Goals this quarter',
      description: 'Objectives you own or contribute to.',
      actions: h('button', null, 'Add a goal'),
      footer: h('span', null, 'Updated today'),
      padding: 'sm',
    }, h('p', null, 'Three goals')));
    const order = [...card().querySelectorAll('h2, p, button, span')].map((n) => n.textContent);
    expect(order).toEqual(['Goals this quarter', 'Objectives you own or contribute to.', 'Add a goal', 'Three goals', 'Updated today']);
    expect(card().dataset['padding']).toBe('sm');
  });

  it('takes the heading level from the page and names a section by its heading', () => {
    render(h(Card, { as: 'section', heading: 'One-on-ones', headingLevel: 3 }));
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('One-on-ones');
    expect(card().tagName).toBe('SECTION');
    expect(document.getElementById(card().getAttribute('aria-labelledby') ?? '')?.textContent).toBe('One-on-ones');
  });

  it('as a list item, is an li with no region name', () => {
    render(h('ul', null, h(Card, { as: 'li', heading: 'A card in a list' })));
    expect(card().tagName).toBe('LI');
    expect(card().hasAttribute('aria-labelledby')).toBe(false);
  });

  it('interactive: one link, in the heading, named by the heading; nothing interactive is nested in it', () => {
    render(h(Card, { variant: 'interactive', heading: 'Tech Manager A', href: '/people/p1', footer: h('button', null, 'Message') }, 'Four open goals'));
    expect(card().dataset['variant']).toBe('interactive');
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]?.textContent).toBe('Tech Manager A');
    expect(links[0]?.getAttribute('href')).toBe('/people/p1');
    expect(links[0]?.parentElement?.tagName).toBe('H2');
    expect(links[0]?.querySelector('button, a')).toBeNull();
    expect(card().querySelector('[data-icon="chevron"]')?.getAttribute('data-direction')).toBe('right');
  });

  it('passes a class name through', () => {
    render(h(Card, { className: 'wide' }, 'x'));
    expect(card().classList.contains('wide')).toBe(true);
  });
  it('takes its padding and the gaps inside it from the spacing roles (--space-card, --space-body, --space-tight), and its edge from --color-border-subtle', async () => {
    const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
    const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./Card.module.css', import.meta.url).pathname)}`, 'utf8');
    const rootRule = /\.root\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(rootRule).toMatch(/padding:\s*var\(--space-card\);/);
    expect(rootRule).toMatch(/gap:\s*var\(--space-body\);/);
    expect(rootRule).toMatch(/border:\s*var\(--size-border\) solid var\(--color-border-subtle\);/);
    expect(source).not.toMatch(/padding:\s*var\(--space-5\)/);
  });
});
