// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from './EmptyState.tsx';

afterEach(cleanup);

const root = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="empty-state"]')!;

describe('EmptyState', () => {
  it('shows a title, a sentence and the primary action before the secondary one', () => {
    render(h(EmptyState, {
      title: 'No goals yet',
      action: h('button', null, 'Add a goal'),
      secondaryAction: h('a', { href: '/help/goals' }, 'How goals work'),
    }, 'Goals you own or contribute to appear here.'));
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('No goals yet');
    const order = [...root().querySelectorAll('h3, p, button, a')].map((n) => n.textContent);
    expect(order).toEqual(['No goals yet', 'Goals you own or contribute to appear here.', 'Add a goal', 'How goals work']);
  });

  it('leaves out what it has nothing for, and takes its heading level from the page', () => {
    render(h(EmptyState, { title: 'No feedback requests', headingLevel: 2 }));
    expect(screen.getByRole('heading', { level: 2 })).toBeTruthy();
    expect(root().children).toHaveLength(1);
    expect(root().querySelector('p')).toBeNull();
    expect(root().hasAttribute('data-bordered')).toBe(false);
    expect(root().style.getPropertyValue('--empty-rows')).toBe('');
  });

  it('reserves whole rows of block size, and can draw its own card', () => {
    render(h(EmptyState, { title: 'No one-on-ones yet', reserveRows: 6.9, bordered: true }));
    expect(root().style.getPropertyValue('--empty-rows')).toBe('6');
    expect(root().getAttribute('data-bordered')).toBe('true');
  });

  it('ignores a reserve that is not a positive number', () => {
    render(h(EmptyState, { title: 'Nothing here', reserveRows: Number.NaN }));
    expect(root().style.getPropertyValue('--empty-rows')).toBe('');
  });

  it('is centred by default and a row of words and action when compact', () => {
    render(h(EmptyState, { title: 'No goals', action: h('button', null, 'Add') }));
    expect(root().getAttribute('data-size')).toBeNull();
    cleanup();
    render(h(EmptyState, { title: 'No goals', size: 'compact', action: h('button', null, 'Add') }));
    expect(root().getAttribute('data-size')).toBe('compact');
  });
});
