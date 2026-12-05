// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactElement, createElement as h, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Select, SelectItem, SelectSection } from './Select.tsx';

afterEach(cleanup);

const describedBy = (el: HTMLElement): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);

// synthetic personas, grouped by team as the staging picker groups them (08 §A4.1a)
const TEAMS = [
  { id: 'tech', title: 'Tech', people: [{ id: 'tech-engineer', label: 'An engineer' }, { id: 'tech-manager', label: 'Their manager' }] },
  { id: 'hr', title: 'HR and administration', people: [{ id: 'hr-admin-1', label: 'An HR admin' }] },
];

function personas(extra: Record<string, unknown> = {}): ReactElement {
  return h(Select<(typeof TEAMS)[number]>, {
    label: 'Persona',
    placeholder: 'Choose a persona',
    items: TEAMS,
    children: (team) => h(SelectSection<(typeof TEAMS)[number]['people'][number]>, {
      id: team.id, title: team.title, items: team.people,
      children: (p) => h(SelectItem, { id: p.id, children: p.label }),
    }),
    ...extra,
  });
}

function open(): HTMLElement {
  act(() => fireEvent.click(screen.getByRole('button')));
  return screen.getByRole('listbox');
}

describe('Select (CMP-07) in its Field (CMP-20)', () => {
  it('is a button named by its value and its label, filling the field, md by default', () => {
    render(personas());
    const trigger = screen.getByRole('button');
    expect(trigger.textContent).toBe('Choose a persona');
    const names = (trigger.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(names).toEqual(['Choose a persona', 'Persona']);
    expect(trigger.dataset['size']).toBe('md');
    expect(trigger.closest('[data-component="select"]')).not.toBeNull();
  });

  it('opens its list in the Popover, grouped by titled sections, with every option\'s tick in place', () => {
    render(personas());
    const list = open();
    expect(list.closest('[data-component="popover"]')).not.toBeNull();
    const tech = within(list).getByRole('group', { name: 'Tech' });
    expect(within(tech).getAllByRole('option').map((o) => o.textContent)).toEqual(['An engineer', 'Their manager']);
    expect(within(list).getByRole('group', { name: 'HR and administration' })).toBeTruthy();
    for (const option of within(list).getAllByRole('option')) {
      expect(option.querySelector('[data-icon="check"]')).not.toBeNull(); // reserved in every option
    }
  });

  it('chooses an option: reports its id, shows it in the trigger, closes and returns focus', async () => {
    const onChange = vi.fn();
    render(personas({ onChange }));
    const list = open();
    act(() => fireEvent.click(within(list).getByRole('option', { name: 'Their manager' })));
    expect(onChange).toHaveBeenCalledWith('tech-manager');
    expect(screen.queryByRole('listbox')).toBeNull();
    const trigger = screen.getByRole('button');
    expect(trigger.textContent).toBe('Their manager');
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('marks the chosen option selected when it opens again', () => {
    render(personas({ defaultValue: 'hr-admin-1' }));
    const chosen = within(open()).getByRole('option', { name: 'An HR admin' });
    expect(chosen.getAttribute('aria-selected')).toBe('true');
    expect(chosen.hasAttribute('data-selected')).toBe(true);
  });

  it('opens from the keyboard and closes on Escape, back on the trigger', async () => {
    render(personas());
    const trigger = screen.getByRole('button');
    act(() => trigger.focus());
    act(() => fireEvent.keyDown(trigger, { key: 'ArrowDown' }));
    const list = screen.getByRole('listbox');
    act(() => fireEvent.keyDown(document.activeElement ?? list, { key: 'Escape' }));
    expect(screen.queryByRole('listbox')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('can\'t open while it has no options, so a list still loading keeps the trigger as it is', () => {
    render(h(Select<{ id: string; label: string }>, {
      label: 'Persona', placeholder: 'Loading personas…', items: [], children: (p) => h(SelectItem, { id: p.id, children: p.label }),
    }));
    act(() => fireEvent.click(screen.getByRole('button')));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('button').textContent).toBe('Loading personas…');
  });

  it('shows the caller\'s error under the trigger, read after the guidance, and marks the field invalid', () => {
    render(personas({ description: 'Each persona is a seeded person.', errorMessage: 'Choose a persona to sign in as.' }));
    const trigger = screen.getByRole('button');
    expect(describedBy(trigger)).toEqual(['Each persona is a seeded person.', 'Choose a persona to sign in as.']);
    const field = trigger.closest('[data-component="select"]')!;
    expect(field.hasAttribute('data-invalid')).toBe(true);
    expect(trigger.nextElementSibling?.querySelector('[data-icon="error"]')).not.toBeNull();
  });

  it('hands its ref to the trigger, so code can focus the field, and its id names the trigger', () => {
    const ref = createRef<HTMLButtonElement>();
    render(personas({ ref, id: 'persona' }));
    const trigger = screen.getByRole('button');
    expect(ref.current).toBe(trigger);
    expect(trigger.id).toBe('persona'); // ErrorSummary's links go by this id
    act(() => ref.current?.focus());
    expect(document.activeElement).toBe(trigger);
  });

  it('offers sm for table rows, and has no disabled state yet (paused mode decides it)', () => {
    render(personas({ size: 'sm' }));
    expect(screen.getByRole('button').dataset['size']).toBe('sm');
    // @ts-expect-error isDisabled is deferred: SCR-01 needs none, and paused mode decides its form
    h(Select, { label: 'Persona', isDisabled: true, children: null });
  });
});
