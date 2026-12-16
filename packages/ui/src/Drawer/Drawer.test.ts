// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Fragment, type ReactElement, createElement as h, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { DialogTrigger } from '../Dialog/Dialog.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { TextField } from '../TextField/TextField.tsx';
import { Drawer, type DrawerProps } from './Drawer.tsx';

afterEach(cleanup);

const goal = (extra: Partial<DrawerProps> = {}): ReactElement =>
  h(Drawer, {
    title: 'Reach 500 sign-ups',
    description: 'Owned by Tech Manager A.',
    children: h(TextField, { label: 'Progress note' }),
    footer: h(Fragment, null, h(Button, { slot: 'close', children: 'Cancel' }), h(Button, { variant: 'primary', children: 'Save goal' })),
    ...extra,
  });

const focusOn = (el: HTMLElement): Promise<void> => waitFor(() => expect(document.activeElement).toBe(el));
const escape = (): void => {
  act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
};

function openFromTrigger(drawer: ReactElement = goal()): HTMLElement {
  render(h('div', null, h('main', null, 'Page'), h(DialogTrigger, null, h(Button, { children: 'Open goal' }), drawer)));
  const opener = screen.getByRole('button', { name: 'Open goal' });
  act(() => opener.focus());
  act(() => fireEvent.keyDown(opener, { key: 'Enter' }));
  act(() => fireEvent.keyUp(opener, { key: 'Enter' }));
  return opener;
}

describe('Drawer', () => {
  it('is closed until it is opened', () => {
    render(goal({ isOpen: false }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is a dialog named by its title and described by its description, in reading order', () => {
    render(goal({ isOpen: true, size: 'lg' }));
    const drawer = screen.getByRole('dialog', { name: 'Reach 500 sign-ups' });
    const described = document.getElementById(drawer.getAttribute('aria-describedby') ?? '');
    expect(described?.textContent).toBe('Owned by Tech Manager A.');
    expect(drawer.querySelector('h2')?.textContent).toBe('Reach 500 sign-ups');
    expect([drawer.dataset['component'], drawer.dataset['size']]).toEqual(['drawer', 'lg']);
    // header (title, description, close), then the body, then the footer
    expect(within(drawer).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Close', 'Cancel', 'Save goal']);
    expect([...drawer.children].map((part) => part.textContent)).toEqual(['Reach 500 sign-upsOwned by Tech Manager A.', 'Progress note', 'CancelSave goal']);
  });

  it('puts focus on its title when it opens, never on the panel, and draws no ring on the panel', async () => {
    render(goal({ isOpen: true }));
    const drawer = screen.getByRole('dialog', { name: 'Reach 500 sign-ups' });
    await waitFor(() => expect(document.activeElement).toBe(drawer.querySelector('h2')));
    expect(document.activeElement).not.toBe(drawer);
    const css = await moduleCss(new URL('./Drawer.module.css', import.meta.url));
    expect(css).not.toMatch(/\.surface:focus-visible\s*{[^}]*outline:\s*var\(--size-focus-ring\) solid var\(--color-focus-ring\)/);
  });

  it('keeps its footer a button tall and anchors a leading control at the start, so the actions arriving with a read move nothing', async () => {
    const css = await moduleCss(new URL('./Drawer.module.css', import.meta.url));
    const footer = declarations(css, '.footer').join(' ');
    expect(footer).toMatch(/min-block-size:\s*calc\(var\(--size-control-md\) \+ 2 \* var\(--space-4\) \+ var\(--size-border\)\)/);
    expect(footer).toMatch(/box-sizing:\s*border-box/);
    expect(declarations(css, '.footer > [data-footer-lead]').join(' ')).toMatch(/margin-inline-end:\s*auto/);
  });

  it('can keep a phone\'s sheet at its tallest, so what arrives after it opens does not grow it', async () => {
    render(goal({ isOpen: true, tallOnPhone: true }));
    expect(document.querySelector('[data-tall]')).not.toBeNull();
    cleanup();
    render(goal({ isOpen: true }));
    expect(document.querySelector('[data-tall]')).toBeNull();
    const css = await moduleCss(new URL('./Drawer.module.css', import.meta.url));
    expect(/@media \(width < 600px\)\s*{\s*\.modal\[data-tall\]\s*{([^}]*)}/.exec(css)?.[1]).toMatch(/min-block-size:\s*90svh/); // below 600 only
  });

  it('leaves focus on a field that took it (autoFocus) instead of moving it to the title', async () => {
    render(goal({ isOpen: true, children: h(TextField, { label: 'Progress note', autoFocus: true }) }));
    const drawer = screen.getByRole('dialog', { name: 'Reach 500 sign-ups' });
    await waitFor(() => expect(document.activeElement).toBe(within(drawer).getByRole('textbox')));
  });

  it('has no footer or description unless given them, and is md by default', () => {
    render(h(Drawer, { isOpen: true, title: 'Feedback from Peer B', children: 'Synthetic feedback text.' }));
    const drawer = screen.getByRole('dialog', { name: 'Feedback from Peer B' });
    expect(drawer.hasAttribute('aria-describedby')).toBe(false);
    expect(drawer.children).toHaveLength(2);
    expect(drawer.dataset['size']).toBe('md');
  });

  it('traps the page behind it, and returns focus to the opener when Escape or the close button closes it', async () => {
    const opener = openFromTrigger();
    const drawer = screen.getByRole('dialog');
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true));
    expect(document.querySelector('main')?.closest('[inert], [aria-hidden="true"]')).not.toBeNull();
    escape();
    expect(screen.queryByRole('dialog')).toBeNull();
    await focusOn(opener);

    act(() => fireEvent.click(opener));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    expect(screen.queryByRole('dialog')).toBeNull();
    await focusOn(opener);
  });

  it('names its icon-only close button in a tooltip as well, with the same words', () => {
    render(goal({ isOpen: true, closeLabel: 'Close goal' }));
    act(() => void fireEvent.keyDown(document.body, { key: 'Tab' }));
    act(() => screen.getByRole('button', { name: 'Close goal' }).focus());
    expect(document.querySelector('[data-component="tooltip"]')?.textContent).toBe('Close goal');
  });

  it('is controlled: Escape, the close button and a footer close slot each ask the owner to close it', () => {
    const onOpenChange = vi.fn();
    render(goal({ isOpen: true, onOpenChange, closeLabel: 'Close goal' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close goal' })));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));
    act(() => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }));
    expect(onOpenChange.mock.calls).toEqual([[false], [false], [false]]);
    expect(screen.getByRole('dialog')).toBeTruthy(); // still open: the owner decides
  });

  it('follows its owner\'s state, as a page that keeps it in the URL does', () => {
    function Page(): ReactElement {
      const [open, setOpen] = useState(false);
      return h('div', null, h(Button, { onPress: () => setOpen(true), children: 'Open goal' }), goal({ isOpen: open, onOpenChange: setOpen }));
    }
    render(h(Page));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Open goal' })));
    expect(screen.getByRole('dialog', { name: 'Reach 500 sign-ups' })).toBeTruthy();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('returns focus to what opened it when its owner closes it, by Escape or its close button', async () => {
    function Page(): ReactElement {
      const [open, setOpen] = useState(false);
      return h('div', null, h(Button, { onPress: () => setOpen(true), children: 'Open goal' }), goal({ isOpen: open, onOpenChange: setOpen }));
    }
    render(h(Page));
    const opener = screen.getByRole('button', { name: 'Open goal' });
    for (const close of [escape, () => act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })))]) {
      act(() => opener.focus());
      act(() => fireEvent.click(opener));
      await waitFor(() => expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true));
      close();
      expect(screen.queryByRole('dialog')).toBeNull();
      await focusOn(opener);
    }
  });

  it('closes on a press on the scrim, unless that is turned off', () => {
    const press = (): void => {
      const scrim = screen.getByRole('dialog').parentElement?.parentElement;
      if (!scrim) throw new Error('no scrim');
      act(() => fireEvent.pointerDown(scrim, { button: 0, pointerType: 'mouse' }));
      act(() => fireEvent.pointerUp(scrim, { button: 0, pointerType: 'mouse' }));
      act(() => fireEvent.click(scrim));
    };
    const onOpenChange = vi.fn();
    const { unmount } = render(goal({ isOpen: true, onOpenChange }));
    press();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    unmount();

    const kept = vi.fn();
    render(goal({ isOpen: true, onOpenChange: kept, isDismissable: false }));
    press();
    expect(kept).not.toHaveBeenCalled();
  });

  it('keeps Escape for the action while it runs, if asked', () => {
    const onOpenChange = vi.fn();
    render(goal({ isOpen: true, onOpenChange, isKeyboardDismissDisabled: true }));
    act(() => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('moves by transform and opacity only, on the motion tokens, and leaves quicker than it arrives', async () => {
    const css = await moduleCss(new URL('./Drawer.module.css', import.meta.url));
    expect(css.match(/transition-property:\s*([^;]+);/g)?.every((d) => /:\s*(opacity|transform)(, (opacity|transform))?;/.test(d))).toBe(true);
    expect(css.match(/transition-duration:\s*([^;]+);/g)?.every((d) => d.includes('var(--motion-'))).toBe(true);
    expect(declarations(css, '.modal').join()).toContain('transition-duration: var(--motion-slow)');
    expect(declarations(css, '.modal[data-exiting]').join()).toContain('transition-duration: var(--motion-base)');
    expect(declarations(css, '.modal[data-exiting]').join()).toContain('var(--motion-ease-exit)');
    // the body is the kit's ScrollArea: it clips, and the ScrollArea inside scrolls
    expect(declarations(css, '.body').join()).toContain('overflow: hidden');
  });
});

describe('Drawer with fill', () => {
  it('lets its children bring their own body and footer: it draws neither of its own, and the header stays', () => {
    render(goal({ isOpen: true, fill: true, children: h('p', null, 'The form is here') }));
    const drawer = screen.getByRole('dialog', { name: 'Reach 500 sign-ups' });
    expect(within(drawer).getByText('The form is here')).toBeTruthy();
    expect(drawer.querySelector('[data-component="scroll-area"]')).toBeNull();
    expect(within(drawer).queryByRole('button', { name: 'Save goal' })).toBeNull(); // `footer` is not drawn: the children's own is
    expect(within(drawer).getByRole('button', { name: 'Close' })).toBeTruthy();
  });
});

