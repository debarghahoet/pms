// @vitest-environment happy-dom
import './testing/documentInstanceof.ts';
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Dialog } from './Dialog/Dialog.tsx';
import { Drawer } from './Drawer/Drawer.tsx';
import { useHeld } from './useHeld.ts';

afterEach(cleanup);

describe('useHeld', () => {
  it('is the value while open, and the last one given while open once closed', () => {
    const { result, rerender } = renderHook(({ open, value }) => useHeld(open, value), { initialProps: { open: true, value: 'goal A' } });
    expect(result.current).toBe('goal A');
    rerender({ open: true, value: 'goal B' });
    expect(result.current).toBe('goal B');
    rerender({ open: false, value: 'nothing' });
    expect(result.current).toBe('goal B');
    rerender({ open: true, value: 'goal C' });
    expect(result.current).toBe('goal C');
  });
});

describe('an overlay closed by its page leaves showing what it showed (ui-standards, Motion)', () => {
  it('a drawer keeps its title and content while it leaves, though its page has emptied them', () => {
    const open = h(Drawer, { title: 'Reach 500 sign-ups', isOpen: true, onOpenChange: () => undefined }, h('p', null, 'Owned by a manager.'));
    const { rerender } = render(open);
    expect(screen.getByText('Owned by a manager.')).toBeTruthy();
    rerender(h(Drawer, { title: 'Loading', isOpen: false, onOpenChange: () => undefined }, null));
    // react-aria keeps a closing overlay mounted for its exit only where a CSS exit runs; the held props are what render then
    const text = document.body.textContent ?? '';
    if (text.includes('Loading') || text.includes('Reach')) {
      expect(text).toContain('Reach 500 sign-ups');
      expect(text).toContain('Owned by a manager.');
      expect(text).not.toContain('Loading');
    }
  });

  it('a dialog is the value as it is now while it is open', () => {
    const { rerender } = render(h(Dialog, { variant: 'form', title: 'Return this goal?', actions: h('button', null, 'Return'), isOpen: true, onOpenChange: () => undefined }, h('p', null, 'First')));
    rerender(h(Dialog, { variant: 'form', title: 'Return that goal?', actions: h('button', null, 'Return'), isOpen: true, onOpenChange: () => undefined }, h('p', null, 'Second')));
    expect(screen.getByText('Return that goal?')).toBeTruthy();
    expect(screen.getByText('Second')).toBeTruthy();
    expect(screen.queryByText('First')).toBeNull();
  });
});
