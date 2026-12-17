// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { PageHeader } from './PageHeader.tsx';

afterEach(cleanup);

describe('PageHeader (CMP-28)', () => {
  it('is a header with one h1 that can take focus from code, and names the document "[Page] · PMS"', () => {
    render(h(PageHeader, { title: 'Check-in with a report · Tech growth check-ins · February 2027' }));
    const header = document.querySelector('header[data-component="page-header"]');
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(header?.contains(h1)).toBe(true);
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(document.title).toBe('Check-in with a report · Tech growth check-ins · February 2027 · PMS');
  });

  it('puts the back link first, then the title with its status and meta, then the actions, then the stamp', () => {
    render(h(PageHeader, {
      title: 'Check-in record',
      documentTitle: 'Check-in record, 12 Feb 2027',
      back: { href: '/tasks', label: 'My tasks' },
      status: h('span', { 'data-testid': 'chip' }, 'Submitted'),
      meta: 'Fri 12 Feb 2027 · by a manager',
      stamp: h('p', null, 'Data as of 10:42 IST'),
      actions: h('button', null, 'Print'),
    }));
    const header = document.querySelector('header');
    const order = [...(header?.querySelectorAll('a, h1, button, [data-testid="chip"], span, p') ?? [])].map((n) => n.textContent);
    expect(order).toEqual(['My tasks', 'Check-in record', 'Submitted', 'Fri 12 Feb 2027 · by a manager', 'Print', 'Data as of 10:42 IST']); // on a narrow screen the actions wrap under the title's line, never between
    expect(screen.getByRole('link', { name: 'My tasks' }).getAttribute('href')).toBe('/tasks');
    expect(document.title).toBe('Check-in record, 12 Feb 2027 · PMS');
  });

  it('leaves out the rows it has nothing for', () => {
    render(h(PageHeader, { title: 'My tasks' }));
    const header = document.querySelector('header');
    expect(header?.children).toHaveLength(1);
    expect(header?.querySelector('a')).toBeNull();
  });

  it('has one title row height with or without actions, and one meta line height with or without a chip', async () => {
    const css = await moduleCss(new URL('./PageHeader.module.css', import.meta.url));
    // the row, the title and the actions are each at least a control high and centre their content, so a button changes nothing
    for (const selector of ['.titleRow', '.title', '.actions']) expect(declarations(css, selector).join(' '), selector).toMatch(/min-block-size:\s*var\(--size-control-md\)/);
    expect(declarations(css, '.titleRow').join(' ')).not.toMatch(/align-items:\s*baseline/);
    expect(declarations(css, '.meta').join(' ')).toMatch(/min-block-size:\s*var\(--size-chip\)/);
    // the same boxes are drawn with and without actions
    const boxes = (props: object): string[] => {
      render(h(PageHeader, { title: 'Reviews', ...props }));
      const found = [...document.querySelectorAll('header div, header h1')].map((n) => n.className.replace(/_[a-z0-9]+$/i, '')).filter((name) => !/actions/.test(name));
      cleanup();
      return found;
    };
    expect(boxes({ actions: h('button', null, 'New cycle') })).toEqual(boxes({}));
    render(h(PageHeader, { title: 'Reviews', reserveMeta: true }));
    expect(document.querySelector('header')?.children).toHaveLength(1);
    expect(document.querySelectorAll('[class*="meta"]')).toHaveLength(1); // the room is kept, with nothing in it
  });
  it('draws one muted purpose line right under the title, before the status and meta line (ui-standards 5.8)', async () => {
    render(h(PageHeader, { title: 'Goals', purpose: 'Your goals this quarter. Keep their progress up to date.', status: h('span', null, 'Open'), meta: 'Q1' }));
    const line = document.querySelector('[data-purpose]');
    expect(line?.tagName).toBe('P');
    expect(line?.textContent).toBe('Your goals this quarter. Keep their progress up to date.');
    expect(line?.previousElementSibling?.tagName).toBe('H1');
    expect(line?.nextElementSibling?.textContent).toBe('OpenQ1');
    cleanup();
    render(h(PageHeader, { title: 'Goals' }));
    expect(document.querySelector('[data-purpose]')).toBeNull();
    const css = await moduleCss(new URL('./PageHeader.module.css', import.meta.url));
    expect(declarations(css, '.purpose').join(' ')).toMatch(/color:\s*var\(--color-text-muted\)/);
    expect(declarations(css, '.purpose').join(' ')).toMatch(/font-size:\s*var\(--text-ui\)/);
  });
});
