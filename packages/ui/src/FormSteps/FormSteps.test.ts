// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FormShell, type FormShellProps } from '../FormShell/FormShell.tsx';
import { TextField } from '../TextField/TextField.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { FormSteps, type FormStep, type FormStepsLabels } from './FormSteps.tsx';
import { StepButtons } from './StepButtons.tsx';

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
    // the steps draw no buttons: the footer does, here a StepButtons of the host's own
    return h('div', null,
      h(FormSteps, { 'aria-label': 'Parts', steps: steps(extra.done), current, onCurrentChange: setCurrent, labels: LABELS }),
      h(StepButtons, { index: current, total: 3, labels: LABELS, onChange: setCurrent }, h('button', { type: 'submit' }, 'Send')),
    );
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

  it('moves with Next and Previous, puts focus on the new part, and holds Next\'s slot for the last action on the last part', () => {
    render(page());
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    expect(screen.getByRole('textbox', { name: 'Field Two' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Two' }));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    expect(screen.getByRole('textbox', { name: 'Field Three' })).toBeTruthy();
    // Next is not drawn on the last part, but its slot is: it is hidden and out of the tab order, and the last action holds the place
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull(); // hidden from assistive technology
    expect(document.querySelector('[data-slot="next"]')?.hasAttribute('data-unused')).toBe(true);
    expect(document.querySelector('[data-slot="last"]')?.hasAttribute('data-unused')).toBe(false);
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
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

  it('inside a FormShell, its footer draws Previous, Next and the submit in slots that keep their place on every part, with the hint and the status', () => {
    const Page = (): ReactElement => {
      const [current, setCurrent] = useState(0);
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
        hideSubmit: current !== 2,
        children: h(FormSteps, { 'aria-label': 'Parts', steps: steps(), current, onCurrentChange: setCurrent, labels: LABELS }),
      };
      return h(FormShell<{ a: string }> as never, props);
    };
    render(h(Page));
    const footer = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="action-bar"]')!;
    const layout = (): string[] => [...footer().querySelectorAll('button, [class*="hint"]')].map((n) => n.textContent ?? '');
    const before = layout();
    expect(before).toEqual(['Previous', 'Next', 'Send', 'Ctrl+Enter sends']);
    // the steps' own part holds no buttons: they are in the footer only
    const inSteps = [...document.querySelectorAll('[data-component="form-steps"] button')].map((b) => b.textContent);
    expect(inSteps.some((t) => /Previous|Next|Send/.test(t ?? ''))).toBe(false);
    const unused = (slot: 'next' | 'last'): boolean => document.querySelector(`[data-slot="${slot}"]`)?.hasAttribute('data-unused') === true;
    expect([unused('next'), unused('last')]).toEqual([false, true]);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    expect([unused('next'), unused('last')]).toEqual([true, false]);
    expect(layout()).toEqual(before); // the same buttons in the same order, so the same boxes
    expect(screen.getByText('Ctrl+Enter sends')).toBeTruthy();
  });

  it('keeps both slot occupants in one grid cell so the slot is the wider one\'s width on every part', async () => {
    const css = await moduleCss(new URL('./StepButtons.module.css', import.meta.url));
    expect(declarations(css, '.primary').join()).toMatch(/display:\s*inline-grid/);
    expect(declarations(css, '.slot').join()).toMatch(/grid-area:\s*1 \/ 1/);
    expect(declarations(css, '.slot[data-unused]').join()).toMatch(/visibility:\s*hidden/);
    expect(css).not.toMatch(/display:\s*none/);
  });
});
