// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Card } from './Card.tsx';
import { EmptyCard } from './EmptyCard.tsx';
import { moduleCss } from '../testing/moduleCss.ts';

afterEach(cleanup);

const card = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="card"]')!;

describe('Card: a skeleton card holds its more button', () => {
  it('draws the round button inert in the header\'s end slot (so the loaded card\'s header is the same box), and nothing when the menu is real', () => {
    render(h(Card, { heading: 'Goal progress', moreHeld: true }));
    const slot = card().querySelector('[data-slot="more"]');
    expect(slot?.hasAttribute('inert')).toBe(true);
    expect(slot?.querySelector('button')).not.toBeNull();
    cleanup();
    render(h(Card, { heading: 'Goal progress', more: { label: 'More', items: [{ id: 'open', label: 'Open', href: '/goals' }] }, moreHeld: true }));
    expect(card().querySelectorAll('[data-slot="more"]')).toHaveLength(1);
    expect(card().querySelector('[data-slot="more"]')?.hasAttribute('inert')).toBe(false);
  });
});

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

describe('Card header slots (ui-standards 4, "Component anatomy")', () => {
  const full = () =>
    h(Card, {
      heading: 'Goal progress over time',
      info: 'The average progress of your goals, week by week.',
      view: h('span', null, 'view switch'),
      filter: h('span', null, 'filter'),
      actions: h('span', null, 'older action'),
      expand: { label: 'Expand Goal progress over time', table: h('table', null, h('tbody', null, h('tr', null, h('td', null, '57%')))) },
      more: { label: 'More for Goal progress', items: [{ id: 'open', label: 'Open' }] },
    }, h('p', null, 'the chart'));
  const slots = (): (string | null)[] => [...card().querySelectorAll('[data-slot]')].map((node) => node.getAttribute('data-slot'));

  it('draws the info icon right after the title, then the right-hand slots in the fixed order: view switch, filter, expand, overflow', () => {
    render(full());
    // `actions` is the generic slot of older callers: it comes first; then the standard four in their order
    expect(slots()).toEqual(['info', 'actions', 'view', 'filter', 'expand', 'more']);
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.parentElement?.querySelector('[data-slot="info"]')).not.toBeNull(); // the icon sits on the title's line
  });

  it('keeps the same slot order whichever slots a variant fills and whatever order the props come in', () => {
    render(h(Card, { more: { label: 'More', items: [{ id: 'a', label: 'A' }] }, expand: { label: 'Expand' }, filter: h('i', null, 'f'), view: h('i', null, 'v'), heading: 'Table card' }));
    expect(slots()).toEqual(['view', 'filter', 'expand', 'more']);
    cleanup();
    render(h(Card, { heading: 'List card', info: 'What the list is.', more: { label: 'More', items: [{ id: 'a', label: 'A' }] } }));
    expect(slots()).toEqual(['info', 'more']);
  });

  it('gives the info icon the definition: a button named "About ...", the definition as its description, and a tooltip on keyboard focus', async () => {
    render(full());
    const button = screen.getByRole('button', { name: 'About Goal progress over time' });
    expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toBe('The average progress of your goals, week by week.');
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      button.focus();
    });
    expect((await screen.findByRole('tooltip')).textContent).toBe('The average progress of your goals, week by week.');
  });

  it('shows no definition as a subtitle: the info prop adds no paragraph under the heading', () => {
    render(full());
    expect(card().querySelector('p')?.textContent).toBe('the chart'); // the body's, not a description under the title
  });

  it('still takes a description, for the cards whose line is a fact and not a definition', () => {
    render(h(Card, { heading: 'Q4 2026', description: '3 of 4 done' }));
    expect(screen.getByText('3 of 4 done').tagName).toBe('P');
  });

  it('expands into a full-width drawer holding the same content larger, and its data as a table', async () => {
    render(full());
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Expand Goal progress over time' }));
    });
    const drawer = await screen.findByRole('dialog', { name: 'Goal progress over time' });
    expect(drawer.getAttribute('data-size')).toBe('full');
    expect(within(drawer).getByText('the chart')).toBeTruthy(); // the card's body, again, in the drawer
    expect(within(drawer).getByRole('region', { name: 'Data' }).querySelector('table')).not.toBeNull();
    await act(async () => {
      fireEvent.keyDown(drawer, { key: 'Escape' });
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows what `expand.content` gives in the drawer in place of the body, when the larger view is a different drawing', async () => {
    render(h(Card, { heading: 'Chart', expand: { label: 'Expand Chart', content: h('p', null, 'the big chart') } }, h('p', null, 'the small chart')));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Expand Chart' }));
    });
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('the big chart')).toBeTruthy();
    expect(within(drawer).queryByText('the small chart')).toBeNull();
  });

  it('keeps a long title on one line, faded at its edge only when it does not fit, whole in its tooltip', async () => {
    const long = 'A very long card title that goes on and on and on and on and on and on and on and on and on';
    render(h(Card, { heading: long, info: 'Definition.' }));
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.getAttribute('title')).toBe(long);
    expect(heading.textContent).toBe(long); // the whole text stays in the page
    const source = await moduleCss(new URL('./Card.module.css', import.meta.url));
    expect(/\.heading\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/white-space:\s*nowrap;/);
    expect(/\.heading\s*{([^}]*)}/.exec(source)?.[1]).not.toMatch(/mask-image/); // not a short title's end
    expect(/\.heading\[data-clipped\]\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/mask-image/);
    expect(/\.slot\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/flex:\s*none;/); // the icon never gives way to the title
  });
});

describe('EmptyCard', () => {
  it('is a card with the same header and one muted centred line, with no button unless one is given', () => {
    render(h(EmptyCard, { kind: 'rows', heading: 'Needs your attention', info: 'What is waiting for you.', message: 'Nothing is waiting for you.', height: 'chart' }));
    expect(card().dataset['component']).toBe('card');
    expect(screen.getByRole('heading', { name: 'Needs your attention' })).toBeTruthy();
    expect(card().querySelector('[data-slot="info"]')).not.toBeNull();
    expect(screen.getByText('Nothing is waiting for you.').tagName).toBe('P');
    expect(screen.queryAllByRole('button').filter((b) => b.getAttribute('aria-label') === null)).toHaveLength(0);
  });

  it('has at most one button, quiet, when the person can fix it', () => {
    let pressed = 0;
    render(h(EmptyCard, { kind: 'rows', heading: 'Goals', message: 'No goals this quarter yet.', action: { label: 'Add goal', onPress: () => (pressed += 1) } }));
    const buttons = screen.getAllByRole('button', { name: 'Add goal' });
    expect(buttons).toHaveLength(1);
    act(() => fireEvent.click(buttons[0]!));
    expect(pressed).toBe(1);
  });

  it('draws the header\'s icon tile as a 32 square at every width: from the spacing scale, never the touch-sized control token', async () => {
    const source = await moduleCss(new URL('./Card.module.css', import.meta.url));
    const tile = /\.tile\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(tile).toMatch(/min-inline-size:\s*var\(--space-8\);/);
    expect(tile).toMatch(/min-block-size:\s*var\(--space-8\);/);
    expect(tile).not.toMatch(/size-control/); // --size-control-sm is 44 below 600 px
    const tokens = await moduleCss(new URL('../tokens.css', import.meta.url));
    expect(tokens).toMatch(/--space-8:\s*32px;/);
  });

  it('keeps its row height empty, as a fixed card at the row\'s token', async () => {
    render(h(EmptyCard, { kind: 'rows', heading: 'Goals', message: 'Nothing yet.', height: 'panel' }));
    expect(card().hasAttribute('data-fixed')).toBe(true);
    const source = await moduleCss(new URL('./EmptyCard.module.css', import.meta.url));
    expect(/\.panel\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/min-block-size:\s*var\(--layout-row-panel\);/);
    expect(/\.kpi\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/var\(--layout-row-kpi\)/);
    expect(/\.chart\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/var\(--layout-row-chart\)/);
    expect(/\.empty\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/block-size:\s*100%;/);
    const ghost = await moduleCss(new URL('../Placeholder/Placeholder.module.css', import.meta.url));
    expect(/\.message\s*{([^}]*)}/.exec(ghost)?.[1]).toMatch(/color:\s*var\(--color-text-muted\);/);
    expect(/\.message\s*{([^}]*)}/.exec(ghost)?.[1]).toMatch(/text-align:\s*center;/);
  });
});
