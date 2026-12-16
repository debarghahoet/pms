// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Menu, type MenuAction, type MenuProps } from './Menu.tsx';

afterEach(cleanup);

const describedBy = (el: HTMLElement): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);

const ACTIONS: MenuAction[] = [
  { id: 'edit', label: 'Edit goal' },
  { id: 'close', label: 'Close goal', disabledReason: 'Its key results are still open.' },
  { id: 'archive', label: 'Archive goal', tone: 'danger' },
];

function actions(extra: Partial<MenuProps> = {}): ReactElement {
  return h(Menu, { label: 'Goal actions', items: ACTIONS, ...extra });
}

function open(): HTMLElement {
  act(() => fireEvent.click(screen.getByRole('button', { name: 'Goal actions' })));
  return screen.getByRole('menu');
}

describe('Menu', () => {
  it('can be held while what it lists is not known: the trigger keeps its box, is read with its reason and does not open', () => {
    render(h('div', null, h('span', { id: 'why' }, 'Loading goals…'), actions({ items: [], heldReasonId: 'why' })));
    const trigger = screen.getByRole('button', { name: 'Goal actions' });
    expect(trigger.getAttribute('aria-disabled')).toBe('true');
    expect(describedBy(trigger)).toEqual(['Loading goals…']);
    act(() => fireEvent.click(trigger));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('is the kit\'s Button, named by its label, with a chevron, closed until pressed', () => {
    render(actions());
    const trigger = screen.getByRole('button', { name: 'Goal actions' });
    expect(trigger.getAttribute('data-component')).toBe('button');
    expect(trigger.dataset['variant']).toBe('secondary');
    expect(trigger.getAttribute('aria-haspopup')).toBe('true');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.querySelector('[data-icon="chevron"]')).not.toBeNull();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens its actions in the Popover, outside the trigger\'s flow, each with its tone', () => {
    render(actions());
    const menu = open();
    expect(menu.getAttribute('data-component')).toBe('menu');
    expect(menu.closest('[data-component="popover"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Goal actions' }).contains(menu)).toBe(false);
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((i) => i.getAttribute('aria-label') ?? within(i).getByText(/goal$/).textContent)).toEqual(['Edit goal', 'Close goal', 'Archive goal']);
    expect(items.map((i) => i.dataset['tone'])).toEqual(['default', 'default', 'danger']);
  });

  it('runs the chosen action and the menu\'s handler, closes, and returns focus to the trigger', async () => {
    const onAction = vi.fn();
    const onEdit = vi.fn();
    render(actions({ onAction, items: [{ ...ACTIONS[0]!, onAction: onEdit }, ACTIONS[1]!, ACTIONS[2]!] }));
    const trigger = screen.getByRole('button', { name: 'Goal actions' });
    act(() => trigger.focus());
    const item = within(open()).getByRole('menuitem', { name: 'Edit goal' });
    act(() => fireEvent.click(item));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith('edit');
    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('opens from the keyboard on the first action, moves with the arrows, and closes on Escape', async () => {
    render(actions());
    const trigger = screen.getByRole('button', { name: 'Goal actions' });
    act(() => trigger.focus());
    act(() => fireEvent.keyDown(trigger, { key: 'ArrowDown' }));
    const menu = screen.getByRole('menu');
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Edit goal'));
    act(() => fireEvent.keyDown(document.activeElement ?? menu, { key: 'ArrowDown' }));
    // the disabled action is not skipped: a keyboard user reaches it and hears why
    expect(document.activeElement).toBe(within(menu).getAllByRole('menuitem')[1]);
    act(() => fireEvent.keyDown(document.activeElement ?? menu, { key: 'Escape' }));
    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('a disabled action says why, is marked aria-disabled, and does nothing when chosen, leaving the menu open', () => {
    const onAction = vi.fn();
    const onClose = vi.fn();
    render(actions({ onAction, items: [ACTIONS[0]!, { ...ACTIONS[1]!, onAction: onClose }, ACTIONS[2]!] }));
    const item = within(open()).getAllByRole('menuitem')[1]!;
    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(describedBy(item)).toEqual(['Its key results are still open.']);
    act(() => fireEvent.click(item));
    expect(onClose).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeTruthy();
    // the others are not marked
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map((i) => i.getAttribute('aria-disabled'))).toEqual([null, 'true', null]);
  });

  it('a link action is an anchor that navigates through the app\'s router', () => {
    const navigate = vi.fn();
    render(h(RouterProvider, { navigate, children: actions({ items: [{ id: 'open', label: 'Open goal', href: '/goals/g1' }] }) }));
    const item = within(open()).getByRole('menuitem', { name: 'Open goal' });
    expect([item.tagName, item.getAttribute('href')]).toEqual(['A', '/goals/g1']);
    act(() => fireEvent.click(item));
    expect(navigate.mock.calls[0]?.[0]).toBe('/goals/g1');
  });

  it('offers a quiet, small trigger for rows, lined up with the row\'s end', () => {
    render(actions({ variant: 'quiet', size: 'sm', align: 'end', className: 'row-menu' }));
    const trigger = screen.getByRole('button', { name: 'Goal actions' });
    expect([trigger.dataset['variant'], trigger.dataset['size']]).toEqual(['quiet', 'sm']);
    expect(trigger.classList.contains('row-menu')).toBe(true);
    expect(open().closest('[data-component="popover"]')?.getAttribute('data-placement')).toBe('bottom');
  });

  it("takes a fuller name for a trigger repeated down a list, which begins with the visible label and names the menu", () => {
    render(h('div', null, actions({ accessibleName: 'Goal actions: Ship the beta' }), actions({ accessibleName: 'Goal actions: Hire two engineers' })));
    const trigger = screen.getByRole('button', { name: 'Goal actions: Ship the beta' });
    expect(trigger.textContent).toBe('Goal actions');
    expect(screen.getByRole('button', { name: 'Goal actions: Hire two engineers' })).not.toBe(trigger);
    act(() => fireEvent.click(trigger));
    expect(screen.getByRole('menu').getAttribute('aria-labelledby')).toContain(trigger.id);
  });
});
