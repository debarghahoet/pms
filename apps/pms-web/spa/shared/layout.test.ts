// @vitest-environment happy-dom
// The workspace's page layout primitives (docs/dev/workspace-ui.md). PageError's button is exercised in the app, by
// areas/home/pages.test.ts.
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { type ReactElement, Suspense, createElement as h, use } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { CardGrid, Page, PageEmpty, PageError, PageSkeleton, Section, SkeletonAction, SkeletonMore } from './layout.tsx';

afterEach(() => {
  cleanup();
  document.title = '';
});

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./layout.module.css', import.meta.url).pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('Page: data arriving', () => {
  const body = (): Element | null => document.querySelector('[data-component="page"] > div:last-child');
  const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

  it('fades in (--motion-fast) only when it replaces a skeleton page, never when it is drawn with its data', async () => {
    const skeleton = render(h(Page, { purpose: 'What this page is for.', title: 'Goals', busy: true }));
    expect(body()?.getAttribute('data-motion')).toBeNull();
    skeleton.unmount();
    await tick(); // a skeleton that has gone is forgotten once the commit that removed it is over
    render(h(Page, { purpose: 'What this page is for.', title: 'Goals' }, h('p', null, 'Data')));
    expect(body()?.getAttribute('data-motion')).toBeNull(); // a later visit, or a page whose data was ready: no animation
  });

  it('is drawn in the same commit that removes the skeleton: the real page fades in over the skeleton\'s boxes', () => {
    const { rerender } = render(h('div', null, h(Page, { purpose: 'What this page is for.', key: 'pending', title: 'Goals', busy: true })));
    rerender(h('div', null, h(Page, { purpose: 'What this page is for.', key: 'real', title: 'Goals' }, h('p', null, 'Data'))));
    expect(body()?.getAttribute('data-motion')).toBe('arrive');
  });

  it('fades in again on every change from a skeleton to content, the page staying mounted under it (a change of quarter), and each fade ends by itself', async () => {
    let release: () => void = () => undefined;
    const waits = (): Promise<void> => new Promise<void>((resolve) => (release = resolve));
    let waiting: Promise<void> | null = null;
    function Suspender(): null {
      if (waiting) use(waiting);
      return null;
    }
    const fallback = (): ReactElement => h(Page, { purpose: 'What this page is for.', title: 'Goals', busy: true });
    const { rerender } = render(h(Suspense, { fallback: fallback() }, h(Page, { purpose: 'What this page is for.', title: 'Goals' }, h('p', null, 'Data'), h(Suspender))));
    const page = document.querySelector('[data-component="page"]');
    expect(body()?.getAttribute('data-motion')).toBeNull(); // drawn with its data: no fade
    for (let change = 0; change < 2; change += 1) {
      waiting = waits(); // the next quarter's read: the boundary shows the skeleton and keeps the page, hidden, under it
      await act(async () => rerender(h(Suspense, { fallback: fallback() }, h(Page, { purpose: 'What this page is for.', title: 'Goals' }, h('p', null, `Data ${change}`), h(Suspender)))));
      expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
      waiting = null;
      await act(async () => release());
      await tick();
      expect(document.querySelector('[aria-busy="true"]')).toBeNull();
      expect(document.querySelector('[data-component="page"]')).toBe(page); // the same page, revealed: not a new one
      expect(body()?.getAttribute('data-motion')).toBe('arrive');
      act(() => void body()?.dispatchEvent(new Event('animationend')));
      expect(body()?.getAttribute('data-motion')).toBeNull(); // done: a later reveal never replays it
    }
  });

  it('never fades while a change of page cross-fades, so nothing animates twice', () => {
    const matches = document.documentElement.matches.bind(document.documentElement);
    document.documentElement.matches = ((selector: string) => selector === ':active-view-transition-type(page)' || matches(selector)) as typeof matches;
    try {
      const { rerender } = render(h('div', null, h(Page, { purpose: 'What this page is for.', key: 'pending', title: 'Goals', busy: true })));
      rerender(h('div', null, h(Page, { purpose: 'What this page is for.', key: 'real', title: 'Goals' }, h('p', null, 'Data'))));
      expect(body()?.getAttribute('data-motion')).toBeNull();
    } finally {
      document.documentElement.matches = matches;
    }
  });
});

describe('Page', () => {
  it('is the page header, with the one h1 that names the tab, then the body; wide unless asked for the measure', () => {
    const { rerender } = render(h(Page, { purpose: 'What this page is for.', title: 'Goals' }, h('p', null, 'A section')));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Goals');
    expect(document.title).toBe('Goals · PMS');
    const page = document.querySelector('[data-component="page"]');
    expect(page?.getAttribute('data-width')).toBe('wide');
    expect(page?.querySelector('[aria-busy]')).toBeNull();
    rerender(h(Page, { purpose: 'What this page is for.', title: 'New objective', width: 'measure' }));
    expect(page?.getAttribute('data-width')).toBe('measure');
  });

  it('marks its body busy and shown as a skeleton when it stands in for a loading page', () => {
    render(h(Page, { purpose: 'What this page is for.', title: 'Goals', busy: true }, h('p', null, 'bars')));
    const body = screen.getByText('bars').parentElement;
    expect(body?.getAttribute('aria-busy')).toBe('true');
    expect(body?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).closest('[aria-busy]')).toBeNull(); // the title is real
  });
});

describe('a skeleton header\'s held controls', () => {
  it('draws the loaded button, with its icon and words, inert: no focus and no press, its box the loaded one', () => {
    const { container } = render(h(SkeletonAction, { icon: 'plus', children: 'New goal' }));
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.hasAttribute('inert')).toBe(true);
    expect(wrapper.getAttribute('aria-hidden')).toBe('true');
    expect(wrapper.style.display).toBe('contents'); // the wrapper has no box of its own
    expect(within(wrapper).getByText('New goal').closest('button')).not.toBeNull();
    expect(wrapper.querySelector('[data-component="icon"]')).not.toBeNull();
    expect(wrapper.querySelector('[data-pending]')).toBeNull(); // not a spinner in the icon's place
  });

  it('holds the quiet more-actions button the same way', () => {
    const { container } = render(h(SkeletonMore));
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.hasAttribute('inert')).toBe(true);
    expect(wrapper.querySelector('button')).not.toBeNull();
  });
});

describe('Section', () => {
  it('is a region named by its h2, with its note and its one action', () => {
    render(h(Section, { title: 'Objectives', note: 'This quarter', action: h('button', null, 'New objective') }, h('p', null, 'content')));
    const region = screen.getByRole('region', { name: 'Objectives' });
    expect(within(region).getByRole('heading', { level: 2 }).textContent).toBe('Objectives');
    expect(within(region).getByText('This quarter')).toBeTruthy();
    expect(within(region).getByRole('button', { name: 'New objective' })).toBeTruthy();
    expect(within(region).getByText('content')).toBeTruthy();
  });
});

describe('CardGrid', () => {
  it('takes 2, 3 or 4 columns, three by default, and is a list when its cards are one', () => {
    const { container, rerender } = render(h(CardGrid, null, h('div', null, 'a card')));
    expect((container.firstElementChild as HTMLElement).dataset).toMatchObject({ columns: '3' });
    expect(container.firstElementChild?.hasAttribute('data-dense')).toBe(false);
    rerender(h(CardGrid, { columns: 4, dense: true, as: 'list' }, h('li', null, 'a tile')));
    const list = screen.getByRole('list');
    expect(list.dataset).toMatchObject({ columns: '4', dense: 'true' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  it('is equal columns, up to the asked-for count, each at least 200 wide (160 for small tiles): one on a phone, more as the page widens', async () => {
    const source = await css();
    const grid = /\.grid\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(grid).toMatch(/--count:\s*3;/);
    expect(grid).toMatch(/--column-min:\s*calc\(var\(--space-16\) \* 3\.125\);/);
    expect(grid).toMatch(
      /grid-template-columns:\s*repeat\(auto-fill, minmax\(max\(var\(--column-min\), calc\(\(100% - \(var\(--count\) - 1\) \* var\(--space-grid\)\) \/ var\(--count\)\)\), 1fr\)\);/,
    );
    expect(source).toMatch(/\.grid\[data-columns="2"\]\s*{\s*--count:\s*2;/);
    expect(source).toMatch(/\.grid\[data-columns="4"\]\s*{\s*--count:\s*4;/);
    expect(source).toMatch(/\.grid\[data-dense="true"\]\s*{\s*--column-min:\s*calc\(var\(--space-16\) \* 2\.5\);/);
    // no breakpoint: the sidebar takes a width that the viewport's does not tell
    expect(source).not.toMatch(/@media \(width/);
  });

  it('spaces everything from the one scale of roles, so the same kind of gap is the same size on every page', async () => {
    const source = await css();
    const gap = (selector: string) => new RegExp(`${selector.replace(/[.[\]="]/g, '\\$&')}\\s*{[^}]*?\\bgap:\\s*([^;]+);`).exec(source)?.[1];
    expect(gap('.page')).toBe('var(--space-header)'); // the header to the body
    expect(gap('.body')).toBe('var(--space-section)'); // section to section
    expect(gap('.section')).toBe('var(--space-group)'); // a section's heading to its content
    expect(/\.grid\s*{[^}]*?\bgap:\s*([^;]+);/.exec(source)?.[1]).toBe('var(--space-grid)'); // card to card
    // no raw step of the scale is left in the primitives: every gap above is a role
    expect(source).not.toMatch(/gap:\s*var\(--space-(4|6|8)\)/);
  });

  it('lets the wide page use the window\'s width and caps the measure page at the reading measure', async () => {
    const source = await css();
    expect(source).toMatch(/\.page\[data-width="wide"\]\s*{\s*max-inline-size:\s*none;/);
    expect(source).toMatch(/\.page\[data-width="measure"\]\s*{\s*max-inline-size:\s*var\(--layout-measure\);/);
    expect(source.trim().startsWith('@layer components {')).toBe(true);
  });
});

describe('PageEmpty', () => {
  it("is the kit's empty state as a panel: one line at the asked-for level and at most one action; children are not drawn", () => {
    render(h(PageEmpty, { placeholder: { kind: 'rows' }, title: 'No objectives yet.', level: 3, action: h('button', null, 'New objective') }, 'Set the first one.'));
    const panel = document.querySelector('[data-component="empty-state"]') as HTMLElement;
    expect(panel.hasAttribute('data-bordered')).toBe(true);
    expect(within(panel).getByRole('heading', { level: 3 }).textContent).toBe('No objectives yet.');
    expect(within(panel).queryByText('Set the first one.')).toBeNull();
    expect(within(panel).getAllByRole('button')).toHaveLength(1);
    expect(panel.style.getPropertyValue('--empty-rows')).toBe('6'); // a table card's skeleton tall, whatever it stands in for
  });

  it('keeps the reserved height with no action', () => {
    render(h(PageEmpty, { placeholder: { kind: 'rows' }, title: 'No objectives yet.' }));
    const panel = document.querySelector('[data-component="empty-state"]') as HTMLElement;
    expect(within(panel).queryAllByRole('button')).toHaveLength(0);
    expect(panel.style.getPropertyValue('--empty-rows')).toBe('6');
  });
});

describe('PageSkeleton', () => {
  it("shows the route's title at once and a busy region of card or row stand-ins", () => {
    const { rerender } = render(h(PageSkeleton, { purpose: 'What this page is for.', title: 'Goals', columns: 4 }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Goals');
    const busy = () => document.querySelector('[aria-busy="true"]');
    expect(busy()?.getAttribute('data-skeleton')).toBe('shown');
    expect(busy()?.querySelectorAll('[data-component="card"]')).toHaveLength(4);
    rerender(h(PageSkeleton, { purpose: 'What this page is for.', title: 'People', layout: 'list' }));
    expect(busy()?.querySelectorAll('li')).toHaveLength(5);
    expect(busy()?.querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(10);
  });
});

describe('PageError', () => {
  const retry = () => Promise.resolve();

  it('says that an earlier read is out of date as a polite status, because it appears after the person acted', () => {
    render(h(PageError, { variant: 'warning', retry }));
    expect(screen.getByRole('status').textContent).toContain("This may be out of date: it couldn't be refreshed.");
    expect(screen.getByRole('button', { name: 'Load again' })).toBeTruthy();
  });

  it('takes the words the page gives it', () => {
    render(h(PageError, { variant: 'warning', retry }, 'Your goals may be out of date.'));
    expect(within(screen.getByRole('status')).getByText('Your goals may be out of date.')).toBeTruthy();
  });

  it('is not a status when the page failed to load: the route change has named it and its message is the next thing read', () => {
    render(h(PageError, { retry }));
    expect(screen.getByText("This page couldn't be loaded.")).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
