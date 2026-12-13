// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell/AppShell.tsx';
import { Notice } from '../Banner/Notice.tsx';
import { Button } from '../Button/Button.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { ActionBar, type ActionBarProps, DOCK_OFFSET_PROPERTY } from './ActionBar.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function bar(extra: Partial<ActionBarProps> = {}): ReactElement {
  return h(ActionBar, {
    children: [
      h(Button, { key: 'submit', type: 'submit', variant: 'primary', children: 'Submit' }),
      h(Button, { key: 'next', type: 'submit', children: 'Submit and start next' }),
    ],
    ...extra,
  });
}

const root = document.documentElement;
const FIXED = '.root[data-position="fixed-bottom"]';
const sheet = (path: string): Promise<string> => moduleCss(new URL(path, import.meta.url));

/** A declaration's value in a rule's declarations. */
function value(rule: string | undefined, property: string): string {
  return new RegExp(`(?:^|[;\\s])${property}:\\s*([^;]+);`).exec(rule ?? '')?.[1]?.trim() ?? '';
}

/** A length in px: each var() read from the root's inline custom properties (its fallback otherwise), then a calc() sum. */
function px(length: string): number {
  const resolved = length.replace(/var\((--[\w-]+),\s*([^()]+)\)/g, (_all, name: string, fallback: string) => root.style.getPropertyValue(name) || fallback);
  const sum = /^calc\((.+)\)$/.exec(resolved)?.[1] ?? resolved;
  return sum.split('+').reduce((total, term) => total + Number.parseFloat(term), 0);
}

describe('ActionBar (CMP-22)', () => {
  it('is a group named "Form actions", in reading order: status, the actions with the primary first, the hint, the far end', () => {
    render(bar({ status: 'Saved 10:42 IST', hint: 'Ctrl+Enter submits', end: h(Button, { variant: 'quiet', children: 'Discard draft' }) }));
    const group = screen.getByRole('group', { name: 'Form actions' });
    expect(group.closest('[data-component="action-bar"]')?.getAttribute('data-position')).toBe('fixed-bottom');
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Submit', 'Submit and start next', 'Discard draft']);
    expect(group.textContent).toBe('Saved 10:42 ISTSubmitSubmit and start nextCtrl+Enter submitsDiscard draft');
  });

  it('reserves the status line as a polite status region, there before its words, and keeps it as they change', () => {
    const { rerender } = render(bar({ status: '' }));
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    rerender(bar({ status: 'Saving…' }));
    rerender(bar({ status: 'Not saved: retrying' }));
    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent).toBe('Not saved: retrying');
  });

  it('has no status line for a form without autosave', () => {
    render(bar({ position: 'static' }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('group').closest('[data-component="action-bar"]')?.getAttribute('data-position')).toBe('static');
  });

  it('writes the fixed box\'s measured height, hairline included, to --dock-offset on the root, and removes it on unmount', () => {
    let measured: (() => void) | undefined;
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        measured = callback;
      }
      observe(): void {}
      disconnect(): void {}
    });
    const { unmount } = render(bar({ status: '' }));
    expect(root.style.getPropertyValue(DOCK_OFFSET_PROPERTY)).toBe('0px');
    const box = document.querySelector<HTMLElement>('[data-component="action-bar"]');
    if (box) box.getBoundingClientRect = () => DOMRect.fromRect({ width: 1280, height: 89 });
    act(() => measured?.());
    expect(root.style.getPropertyValue(DOCK_OFFSET_PROPERTY)).toBe('89px');
    unmount();
    expect(root.style.getPropertyValue(DOCK_OFFSET_PROPERTY)).toBe('');
  });

  it('lifts nothing when static: its offset stays 0', () => {
    const observe = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      observe = observe;
      disconnect(): void {}
    });
    render(bar({ position: 'static' }));
    expect(root.style.getPropertyValue(DOCK_OFFSET_PROPERTY)).toBe('0px');
    expect(observe).not.toHaveBeenCalled();
  });
});

// AG-00's decision: fixed to the window's bottom at every width. Module CSS isn't loaded under Vitest and happy-dom
// doesn't evaluate calc(), so these read the stylesheets and do the arithmetic with the measured sizes; the cascade
// itself is the browser's (the layout probe, with SCR-04).
describe('the bottom stack: ActionBar fixed at every width', () => {
  it('is fixed to the window\'s bottom on both sides of 600 px: one rule, and no other position in the file', async () => {
    const css = await sheet('./ActionBar.module.css');
    const rules = declarations(css, FIXED);
    expect(rules).toHaveLength(1);
    expect([value(rules[0], 'position'), value(rules[0], 'inset-inline'), value(rules[0], 'inset-block-end')]).toEqual(['fixed', '0', '0']);
    expect(css.match(/(?<![\w-])position:\s*[\w-]+/g)).toEqual(['position: fixed']); // no @media sets another
  });

  it('lines its rows up with the form above: AppShell\'s gutter and content column, then FormShell\'s measure', async () => {
    const [own, shell, form] = await Promise.all([sheet('./ActionBar.module.css'), sheet('../AppShell/AppShell.module.css'), sheet('../FormShell/FormShell.module.css')]);
    const [box] = declarations(own, FIXED);
    const [column] = declarations(own, `${FIXED} .bar`);
    const [rows] = declarations(own, `${FIXED} .row`);
    const [main] = declarations(shell, '.main');
    const [content] = declarations(shell, '.content');
    const [fields] = declarations(form, '.root');
    expect(value(box, 'padding-inline')).toBe(value(main, 'padding-inline')); // the window less <main>'s gutter
    expect([value(column, 'max-inline-size'), value(column, 'margin-inline-start'), value(column, 'margin-inline-end')]).toEqual([value(content, 'max-inline-size'), value(content, 'margin-inline-start'), value(content, 'margin-inline-end')]);
    expect(value(rows, 'max-inline-size')).toBe(value(fields, 'max-inline-size')); // from the column's start, as the form
    expect(own).toMatch(new RegExp(`${FIXED.replace(/[.[\]]/g, '\\$&')} \\.status,\\s*${FIXED.replace(/[.[\]]/g, '\\$&')} \\.row\\s*{`)); // the status line too
    expect([value(box, 'padding-inline'), value(column, 'max-inline-size'), value(column, 'margin-inline-start'), value(rows, 'max-inline-size')])
      .toEqual(['var(--space-page)', 'var(--layout-content-max)', '0', 'var(--layout-measure)']); // and not all empty
  });

  it('sits the notice on the bar, and pads <main>\'s end and the scroll padding by both: 45 + 89 = 134', async () => {
    const observers: (() => void)[] = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        observers.push(callback);
      }
      observe(): void {}
      disconnect(): void {}
    });
    render(h(AppShell, {
      variant: 'minimal', homeHref: '/tasks',
      notice: h(Notice, { kind: 'paused', children: 'The PMS is paused until 05:30 IST.' }),
      children: bar({ status: '' }),
    }));
    const measure = (selector: string, height: number): void => {
      const element = document.querySelector(selector);
      if (element) element.getBoundingClientRect = () => DOMRect.fromRect({ width: 1280, height });
    };
    measure('header', 56);
    measure('[data-component="notice-bar"]', 45); // a one-line notice: 1 + 12 + 20 + 12
    measure('[data-component="action-bar"]', 89); // the hairline, then 12 + 20 + 8 + 36 + 12
    act(() => {
      for (const observed of observers) observed();
    });
    expect(['--header-size', '--dock-size', DOCK_OFFSET_PROPERTY].map((p) => root.style.getPropertyValue(p))).toEqual(['56px', '45px', '89px']);

    const [own, notice, shell] = await Promise.all([sheet('./ActionBar.module.css'), sheet('../Banner/Banner.module.css'), sheet('../AppShell/AppShell.module.css')]);
    const barTop = px(value(declarations(own, FIXED)[0], 'inset-block-end')) + 89;
    const noticeBottom = px(value(declarations(notice, '.dock')[0], 'inset-block-end'));
    expect([barTop, noticeBottom]).toEqual([89, 89]); // on the bar: nothing floats, nothing is covered
    const noticeTop = noticeBottom + 45;
    expect(px(value(declarations(shell, '.main')[0], 'padding-block-end'))).toBe(noticeTop); // the page's end clears both
    const scroll = /^(var\([^()]*\))\s+(calc\(.+\))$/.exec(value(declarations(shell, ':global(html)')[0], 'scroll-padding-block'));
    expect([px(scroll?.[1] ?? ''), px(scroll?.[2] ?? '')]).toEqual([56, noticeTop]); // 2.4.11: a focused field clears all three
  });
});

describe('ActionBar in a drawer', () => {
  const DRAWER = '.root[data-position="drawer"]';

  it('is in flow, writes no fixed box, and is not fixed to the window', () => {
    render(bar({ position: 'drawer', status: '' }));
    const root = screen.getByRole('group', { name: 'Form actions' }).parentElement as HTMLElement;
    expect(root.dataset['position']).toBe('drawer');
    expect(screen.getByRole('status').textContent).toBe('');
    expect(document.querySelector('[data-position="fixed-bottom"]')).toBeNull();
  });

  it('adds no padding of its own (the drawer\'s footer pads), and its row is as tall as a control, so the footer is one height on every step', async () => {
    const own = await sheet('./ActionBar.module.css');
    const [column] = declarations(own, `${DRAWER} .bar`);
    const [row] = declarations(own, `${DRAWER} .row`);
    expect(value(column, 'padding-block')).toBe('0');
    expect(value(row, 'min-block-size')).toBe('var(--size-control-md)');
  });
});

