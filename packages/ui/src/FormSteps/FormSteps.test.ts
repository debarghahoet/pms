// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FormShell, type FormShellProps } from '../FormShell/FormShell.tsx';
import { TextField } from '../TextField/TextField.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { FormSteps, type FormStep, type FormStepsLabels } from './FormSteps.tsx';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const LABELS: FormStepsLabels = { position: (c, t) => `Part ${c} of ${t}`, previous: 'Previous', next: 'Next', first: 'This is the first part', done: 'done' };
const steps = (done: readonly boolean[] = [false, false, false]): FormStep[] =>
  ['One', 'Two', 'Three'].map((label, i) => ({ id: label, label, done: done[i] === true, content: h(TextField, { label: `Field ${label}`, value: '', onChange: () => undefined }) }));

function page(extra: { done?: readonly boolean[]; start?: number } = {}): ReactElement {
  const Page = (): ReactElement => {
    const [current, setCurrent] = useState(extra.start ?? 0);
    return h(FormSteps, { 'aria-label': 'Parts', steps: steps(extra.done), current, onCurrentChange: setCurrent, labels: LABELS });
  };
  return h(Page);
}

const list = (): HTMLElement => screen.getByRole('navigation', { name: 'Parts' });

describe('FormSteps', () => {
  it('shows one part at a time, the first at first, and only that part\'s fields are in the page', () => {
    render(page());
    expect(screen.getByRole('textbox', { name: 'Field One' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Field Two' })).toBeNull();
    expect(screen.getByRole('group', { name: 'One' })).toBeTruthy(); // the part is a named group
  });

  it('lists every part, marks the current one, and ticks the done ones in words as well as in the mark', () => {
    render(page({ done: [true, false, true], start: 1 }));
    const items = within(list()).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['One, done', '2Two', 'Three, done']);
    expect(items[1]?.getAttribute('aria-current')).toBe('step');
    expect(items[0]?.getAttribute('aria-current')).toBeNull();
    expect(items[0]?.hasAttribute('data-done')).toBe(true);
  });

  it('moves with Next and Previous, puts focus on the new part, and has no Next on the last part', () => {
    render(page());
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    expect(screen.getByRole('textbox', { name: 'Field Two' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Two' }));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    expect(screen.getByRole('textbox', { name: 'Field Three' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Previous' })));
    expect(screen.getByRole('textbox', { name: 'Field Two' })).toBeTruthy();
  });

  it('keeps Previous on the first part, disabled with its reason, so the buttons never move', () => {
    render(page());
    const previous = screen.getByRole('button', { name: 'Previous' });
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    expect(previous.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(previous.getAttribute('aria-describedby') as string)?.textContent).toBe('This is the first part');
  });

  it('goes to any part from the list', () => {
    render(page());
    act(() => fireEvent.click(within(list()).getByRole('button', { name: /Three/ })));
    expect(screen.getByRole('textbox', { name: 'Field Three' })).toBeTruthy();
    expect(within(list()).getAllByRole('listitem')[2]?.getAttribute('aria-current')).toBe('step');
  });

  it('says where the person is in words for a narrow screen, and the list is what a wide one shows', async () => {
    render(page({ start: 2 }));
    expect(list().querySelector('[data-part="position"]')?.textContent).toBe('Part 3 of 3');
    const css = await moduleCss(new URL('./FormSteps.module.css', import.meta.url));
    expect(css).toMatch(/@media \(width < 600px\)/);
    expect(declarations(css, '.position').join()).toMatch(/display:\s*none/);
    expect(css).not.toMatch(/:hover|\[data-hovered\]/);
    expect(css).not.toMatch(/overflow:\s*(auto|scroll)/);
  });

  it('shows "Part 2 of 6" and no row of pills at any width when there are more than four parts', async () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ id: `q${i}`, label: `Question ${i + 1}`, content: h('p', null, `Body ${i + 1}`) }));
    render(h(FormSteps, { 'aria-label': 'Parts', steps: many, current: 1, onCurrentChange: () => undefined, labels: LABELS }));
    expect(list().querySelector('[data-part="position"]')?.textContent).toBe('Part 2 of 6');
    expect(list().hasAttribute('data-compact')).toBe(true);
    expect(list().querySelector('ol')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Question 1' })).toBeNull();
    const css = await moduleCss(new URL('./FormSteps.module.css', import.meta.url));
    expect(declarations(css, '.nav[data-compact] .position').join()).toMatch(/display:\s*block/);
    cleanup();
    render(page()); // four or fewer: still the list
    expect(list().hasAttribute('data-compact')).toBe(false);
    expect(list().querySelector('ol')).not.toBeNull();
  });

  it('clamps a step the caller moves out of range, so there is always a part', () => {
    render(h(FormSteps, { 'aria-label': 'Parts', steps: steps(), current: 9, onCurrentChange: () => undefined, labels: LABELS }));
    expect(screen.getByRole('textbox', { name: 'Field Three' })).toBeTruthy();
  });

  it('works inside a FormShell whose submit comes only on the last part, the footer keeping its status', () => {
    const Page = (): ReactElement => {
      const [current, setCurrent] = useState(0);
      const last = current === 2;
      const props: FormShellProps<{ a: string }> = {
        variant: 'draft',
        draft: { a: 'x' },
        onSave: async () => 'saved',
        errors: [],
        validate: () => [],
        onSubmit: async () => undefined,
        submitLabel: 'Send',
        pendingLabel: 'Sending',
        hint: 'Ctrl+Enter sends',
        hideSubmit: !last,
        children: h(FormSteps, { 'aria-label': 'Parts', steps: steps(), current, onCurrentChange: setCurrent, labels: LABELS }),
      };
      return h(FormShell<{ a: string }> as never, props);
    };
    render(h(Page));
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.getByText('Ctrl+Enter sends')).toBeTruthy();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
  });
});
