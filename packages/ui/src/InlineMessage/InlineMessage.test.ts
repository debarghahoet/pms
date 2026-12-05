// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { InlineMessage, type InlineMessageVariant } from './InlineMessage.tsx';

afterEach(cleanup);

const root = (): HTMLElement | null => document.querySelector('[data-component="inline-message"]');

describe('InlineMessage (CMP-32)', () => {
  it.each<[InlineMessageVariant, string, string | null]>([
    ['info', 'info', 'info'],
    ['warning', 'warning', 'triangle'],
    ['error', 'danger', 'error'],
    ['locked', 'info', 'info'],
    ['notice', 'info', null],
  ])('%s: the %s tone with its shape beside the words (%s), never colour alone', (variant, tone, icon) => {
    render(h(InlineMessage, { variant, children: 'Submitted Wed 24 Feb 10:42 IST. Locked.' }));
    expect([root()?.dataset['variant'], root()?.dataset['tone']]).toEqual([variant, tone]);
    expect(root()?.querySelector('[data-icon]')?.getAttribute('data-icon') ?? null).toBe(icon);
    expect(root()?.textContent).toBe('Submitted Wed 24 Feb 10:42 IST. Locked.');
  });

  it('has no role when it comes with the page, and is a polite status when an action brings it', () => {
    const { rerender } = render(h(InlineMessage, { variant: 'warning', children: 'This date is not today.' }));
    expect(screen.queryByRole('status')).toBeNull();
    rerender(h(InlineMessage, { variant: 'warning', live: true, children: 'This date is not today.' }));
    expect(screen.getByRole('status').textContent).toBe('This date is not today.');
  });

  it('puts its actions after the words, in reading order', () => {
    render(h(InlineMessage, {
      variant: 'error',
      children: 'This draft was saved from another tab at 10:41 IST.',
      actions: [h(Button, { key: 'load', children: 'Load that version' }), h(Button, { key: 'keep', children: 'Keep this one' })],
    }));
    expect(root()?.textContent).toBe('This draft was saved from another tab at 10:41 IST.Load that versionKeep this one');
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Load that version', 'Keep this one']);
  });
});
