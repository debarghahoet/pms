// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Timeline } from './Timeline.tsx';

afterEach(cleanup);

const ENTRIES = [
  { id: 'u2', title: 'Progress updated to 60%', meta: 'Tech Manager A · 12 Feb 2027', body: 'Two campaigns shipped this week.' },
  { id: 'u1', title: 'Goal created', meta: 'Tech Engineer B · 2 Feb 2027' },
];

describe('Timeline', () => {
  it('is a named ordered list, one item per entry, in the order given', () => {
    render(h(Timeline, { label: 'Update history', entries: ENTRIES }));
    const list = screen.getByRole('list', { name: 'Update history' });
    expect(list.tagName).toBe('OL');
    expect(list.getAttribute('data-component')).toBe('timeline');
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      'Progress updated to 60%Tech Manager A · 12 Feb 2027Two campaigns shipped this week.',
      'Goal createdTech Engineer B · 2 Feb 2027',
    ]);
  });

  it('hides each rail marker from assistive tech', () => {
    render(h(Timeline, { label: 'Activity', entries: ENTRIES }));
    const markers = document.querySelectorAll('li > [aria-hidden="true"]');
    expect(markers).toHaveLength(2);
    expect([...markers].every((m) => m.textContent === '')).toBe(true);
  });

  it('shows the empty content in place of the list when there are no entries', () => {
    render(h(Timeline, { label: 'Activity', entries: [], empty: h('p', null, 'No updates yet') }));
    expect(screen.queryByRole('list')).toBeNull();
    expect(document.querySelector('[data-component="timeline"]')?.getAttribute('data-empty')).toBe('true');
    expect(screen.getByText('No updates yet')).toBeTruthy();
  });

  it('renders an empty list when there is nothing to show instead', () => {
    render(h(Timeline, { label: 'Activity', entries: [] }));
    expect(within(screen.getByRole('list', { name: 'Activity' })).queryAllByRole('listitem')).toHaveLength(0);
  });
});
