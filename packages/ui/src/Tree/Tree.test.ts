// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h, useState } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { Tree, type TreeNode } from './Tree.tsx';

afterEach(cleanup);

const NODES: TreeNode[] = [
  {
    id: 'o1', textValue: 'Grow the learner base', trailing: h('span', null, '40%'),
    children: [
      { id: 'k1', textValue: 'Reach 500 sign-ups', label: h('strong', null, 'Reach 500 sign-ups'), children: [{ id: 't1', textValue: 'Weekly campaign review' }] },
      { id: 'k2', textValue: 'Publish 12 lessons' },
    ],
  },
  { id: 'o2', textValue: 'Shorten release time' },
];

function Host({ initial = [], onChange }: { initial?: string[]; onChange?: (keys: Set<string>) => void }): ReactElement {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set(initial));
  return h(Tree, {
    label: 'Objectives', nodes: NODES, expandedKeys: keys,
    onExpandedChange: (next) => { onChange?.(next); setKeys(next); },
  });
}

const rows = (): HTMLElement[] => screen.getAllByRole('row');
const names = (): string[] => rows().map((r) => `${r.getAttribute('aria-level')} ${r.getAttribute('aria-label')}`);
const row = (name: string): HTMLElement => screen.getByRole('row', { name });
const press = (el: HTMLElement, key: string): void => {
  act(() => { fireEvent.keyDown(el, { key }); fireEvent.keyUp(el, { key }); });
};
const active = (): string | null => document.activeElement?.getAttribute('aria-label') ?? null;

describe('Tree', () => {
  it('is a named tree grid of rows, collapsed unless a key is expanded, each row with its level', () => {
    render(h(Host));
    const tree = screen.getByRole('treegrid', { name: 'Objectives' });
    expect(tree.getAttribute('data-component')).toBe('tree');
    expect(names()).toEqual(['1 Grow the learner base', '1 Shorten release time']);
    expect(row('Grow the learner base').getAttribute('aria-expanded')).toBe('false');
    expect(row('Shorten release time').hasAttribute('aria-expanded')).toBe(false); // a leaf
  });

  it('shows the children of the expanded keys only: expansion is controlled', () => {
    render(h(Host, { initial: ['o1', 'k1'] }));
    expect(names()).toEqual([
      '1 Grow the learner base', '2 Reach 500 sign-ups', '3 Weekly campaign review', '2 Publish 12 lessons', '1 Shorten release time',
    ]);
    expect(row('Grow the learner base').getAttribute('aria-expanded')).toBe('true');
    expect(row('Weekly campaign review').style.getPropertyValue('--tree-item-level')).toBe('3'); // the indent's input
  });

  it('renders the label and trailing slots, and a toggle only on rows with children, in a reserved cell', () => {
    render(h(Host, { initial: ['o1'] }));
    expect(row('Grow the learner base').textContent).toBe('Grow the learner base40%');
    expect(row('Reach 500 sign-ups').querySelector('strong')?.textContent).toBe('Reach 500 sign-ups');
    expect(within(row('Grow the learner base')).getByRole('button').getAttribute('aria-label')).toBe('Collapse');
    expect(within(row('Reach 500 sign-ups')).getByRole('button').getAttribute('aria-label')).toBe('Expand');
    const leaf = row('Publish 12 lessons');
    expect(within(leaf).queryByRole('button')).toBeNull();
    // the toggle's cell is there all the same, so labels of one level line up
    const cells = (r: HTMLElement): number => r.querySelector('[role="gridcell"] > div')?.children.length ?? 0;
    expect(cells(leaf)).toBe(2);
    expect(cells(row('Grow the learner base'))).toBe(3);
  });

  it('expands with the Right arrow and collapses with the Left arrow, reporting the next keys', () => {
    const onChange = vi.fn();
    render(h(Host, { onChange }));
    const first = row('Grow the learner base');
    act(() => first.focus());
    press(first, 'ArrowRight');
    expect([...(onChange.mock.calls[0]?.[0] as Set<string>)]).toEqual(['o1']);
    expect(names()).toHaveLength(4);
    press(row('Grow the learner base'), 'ArrowLeft');
    expect([...(onChange.mock.calls[1]?.[0] as Set<string>)]).toEqual([]);
    expect(names()).toHaveLength(2);
  });

  it('moves between rows with the Down and Up arrows', () => {
    render(h(Host, { initial: ['o1'] }));
    act(() => row('Grow the learner base').focus());
    press(document.activeElement as HTMLElement, 'ArrowDown');
    expect(active()).toBe('Reach 500 sign-ups');
    press(document.activeElement as HTMLElement, 'ArrowDown');
    expect(active()).toBe('Publish 12 lessons');
    press(document.activeElement as HTMLElement, 'ArrowUp');
    expect(active()).toBe('Reach 500 sign-ups');
  });

  it('toggles from the row\'s own button too', () => {
    const onChange = vi.fn();
    render(h(Host, { onChange }));
    act(() => { fireEvent.click(within(row('Grow the learner base')).getByRole('button')); });
    expect([...(onChange.mock.calls[0]?.[0] as Set<string>)]).toEqual(['o1']);
    expect(names()).toHaveLength(4);
  });

  it('stays as the caller keeps it: without a state change nothing opens', () => {
    const onChange = vi.fn();
    render(h(Tree, { label: 'Objectives', nodes: NODES, expandedKeys: new Set<string>(), onExpandedChange: onChange }));
    act(() => { fireEvent.click(within(row('Grow the learner base')).getByRole('button')); });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(names()).toHaveLength(2);
  });

  it('makes a row with an href a link through the app\'s router: a click or Enter follows it, its toggle does not', () => {
    const navigate = vi.fn();
    const nodes: TreeNode[] = [{ id: 'o1', textValue: 'Grow the learner base', href: '/goals/o1', children: [{ id: 'k1', textValue: 'Reach 500 sign-ups' }] }];
    const onChange = vi.fn();
    render(h(RouterProvider, { navigate, children: h(Tree, { label: 'Objectives', nodes, expandedKeys: new Set<string>(), onExpandedChange: onChange }) }));
    const linked = row('Grow the learner base');
    expect(linked.getAttribute('data-href')).toBe('/goals/o1'); // React Aria's mark, which the stylesheet reads
    act(() => { fireEvent.click(within(linked).getByRole('button')); });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    act(() => { fireEvent.click(linked); });
    expect(navigate.mock.calls.map((c) => c[0])).toEqual(['/goals/o1']);
    act(() => linked.focus());
    press(linked, 'Enter');
    expect(navigate.mock.calls.map((c) => c[0])).toEqual(['/goals/o1', '/goals/o1']);
  });

  it('shows the empty content when there are no nodes', () => {
    render(h(Tree, { label: 'Objectives', nodes: [], expandedKeys: new Set<string>(), onExpandedChange: () => undefined, empty: h('p', null, 'No objectives yet') }));
    expect(screen.getByRole('treegrid', { name: 'Objectives' }).textContent).toBe('No objectives yet');
  });

  it('makes the toggle a touch-high target below 600 px (24 wide, 44 high, inside the 44 high row), so the label keeps its room', async () => {
    const css = await moduleCss(new URL('./Tree.module.css', import.meta.url));
    const narrow = css.slice(css.indexOf('@media (width < 600px)'));
    expect(declarations(narrow, '.toggle').join()).toMatch(/min-block-size:\s*var\(--size-control-touch\)/);
    expect(declarations(css, '.toggle').join()).toMatch(/inline-size:\s*var\(--size-target-min\)/);
  });

  it('keeps every row a list row, 44 high for one line and 56 for two, with no rule between rows (O-02c)', async () => {
    const css = await moduleCss(new URL('./Tree.module.css', import.meta.url));
    expect(declarations(css, '.item').join()).toMatch(/min-block-size:\s*var\(--size-row-regular\)/);
    expect(declarations(css, '.root[data-lines="2"] .item').join()).toMatch(/min-block-size:\s*var\(--size-row-list\)/);
    expect(css).not.toMatch(/border-block-end:\s*var\(--size-border\) solid/);
    render(h(Tree, { label: 'Objectives', nodes: NODES, expandedKeys: new Set<string>(), onExpandedChange: () => undefined, lines: 2 }));
    expect(screen.getByRole('treegrid', { name: 'Objectives' }).getAttribute('data-lines')).toBe('2');
  });
});
