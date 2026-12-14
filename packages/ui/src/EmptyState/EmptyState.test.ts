// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { EmptyState } from './EmptyState.tsx';

afterEach(cleanup);

const ROWS = { kind: 'rows' } as const;
const root = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="empty-state"]')!;

describe('EmptyState', () => {
  it('is one line (the title) and at most one action: children and a second action are no longer drawn', () => {
    render(h(EmptyState, {
      title: 'No goals yet.',
      placeholder: { kind: 'rows' },
      action: h('button', null, 'Add a goal'),
      secondaryAction: h('a', { href: '/help/goals' }, 'How goals work'),
    }, 'Goals you own or contribute to appear here.'));
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('No goals yet.');
    const order = [...root().querySelectorAll('h3, p, button, a')].map((n) => n.textContent);
    expect(order).toEqual(['No goals yet.', 'Add a goal']);
    expect(root().textContent).not.toContain('Goals you own');
  });

  it('looks like one muted 14 line, with the ladder\'s gaps and no 24', async () => {
    const source = await moduleCss(new URL('./EmptyState.module.css', import.meta.url));
    const title = declarations(source, '.title').join(' ');
    expect(title).toMatch(/color:\s*var\(--color-text-muted\)/);
    expect(title).toMatch(/font-size:\s*var\(--text-ui\)/);
    expect(title).not.toMatch(/card-title|font-weight:\s*var\(--font-weight-(medium|bold|semibold)\)/);
    expect(declarations(source, '.root').join(' ')).toMatch(/padding:\s*var\(--space-card\)/);
    expect(source).not.toMatch(/--space-6\b|--space-8\b/);
    expect(source).not.toMatch(/\.body\b/);
  });

  it('leaves out what it has nothing for, and takes its heading level from the page', () => {
    render(h(EmptyState, { placeholder: ROWS, title: 'No feedback requests', headingLevel: 2 }));
    expect(screen.getByRole('heading', { level: 2 })).toBeTruthy();
    // the three quiet rows behind it (O-36) and the line: no paragraph, no actions
    expect(root().children).toHaveLength(2);
    expect(root().getAttribute('data-ghost')).toBe('rows');
    expect(root().querySelector('p')).toBeNull();
    expect(root().hasAttribute('data-bordered')).toBe(false);
    expect(root().style.getPropertyValue('--empty-rows')).toBe('');
  });

  it('reserves whole rows of block size, and can draw its own card', () => {
    render(h(EmptyState, { placeholder: ROWS, title: 'No one-on-ones yet', reserveRows: 6.9, bordered: true }));
    expect(root().style.getPropertyValue('--empty-rows')).toBe('6');
    expect(root().getAttribute('data-bordered')).toBe('true');
  });

  it('ignores a reserve that is not a positive number', () => {
    render(h(EmptyState, { placeholder: ROWS, title: 'Nothing here', reserveRows: Number.NaN }));
    expect(root().style.getPropertyValue('--empty-rows')).toBe('');
  });

  it('is centred by default and a row of words and action when compact', () => {
    render(h(EmptyState, { placeholder: ROWS, title: 'No goals', action: h('button', null, 'Add') }));
    expect(root().getAttribute('data-size')).toBeNull();
    cleanup();
    render(h(EmptyState, { placeholder: ROWS, title: 'No goals', size: 'compact', action: h('button', null, 'Add') }));
    expect(root().getAttribute('data-size')).toBe('compact');
  });
});
