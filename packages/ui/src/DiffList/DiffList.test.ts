// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { DiffList } from './DiffList.tsx';

afterEach(cleanup);

const items = (): string[] => screen.getAllByRole('listitem').map((li) => li.textContent ?? '');

describe('DiffList (CMP-54)', () => {
  it('starts every change with a word, so colour is never the only marker (09 SCR-13)', () => {
    render(h(DiffList, {
      empty: 'No changes from version 3',
      changes: [
        { id: '1', kind: 'added', item: 'Pointer: synthetic delivery focus' },
        { id: '2', kind: 'removed', item: 'Anchor: synthetic legacy wording' },
        { id: '3', kind: 'changed', item: 'Acknowledgement window', from: '14 days', to: '21 days' },
      ],
    }));
    expect(screen.getByRole('list').getAttribute('data-component')).toBe('diff-list');
    expect(items()).toEqual([
      'Added: Pointer: synthetic delivery focus',
      'Removed: Anchor: synthetic legacy wording',
      'Changed from 14 days to 21 days: Acknowledgement window',
    ]);
    expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('data-kind'))).toEqual(['added', 'removed', 'changed']);
  });

  it('adds the optional note, and who and when for settings (SCR-20), each on its own line', () => {
    render(h(DiffList, {
      empty: 'No changes',
      changes: [{ id: 'a', kind: 'changed', item: 'Grace period', from: '3 days', to: '5 days', note: 'Applies from the next cycle.', by: 'HR admin, Wed 24 Feb 10:12 IST' }],
    }));
    const li = screen.getByRole('listitem');
    expect([...li.children].map((c) => c.textContent)).toEqual([
      'Changed from 3 days to 5 days: Grace period',
      'Applies from the next cycle.',
      'HR admin, Wed 24 Feb 10:12 IST',
    ]);
  });

  it('says so when nothing changed, instead of an empty list', () => {
    render(h(DiffList, { changes: [], empty: 'No changes from version 3' }));
    expect(screen.queryByRole('list')).toBeNull();
    const p = screen.getByText('No changes from version 3');
    expect(p.tagName).toBe('P');
    expect(p.getAttribute('data-component')).toBe('diff-list');
  });

  it('keeps list semantics with the bullets removed (role="list")', () => {
    render(h(DiffList, { empty: 'x', changes: [{ id: '1', kind: 'added', item: 'y' }] }));
    expect(document.querySelector('ul')?.getAttribute('role')).toBe('list');
  });
});
