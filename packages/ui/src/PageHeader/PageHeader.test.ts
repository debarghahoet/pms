// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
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
});
