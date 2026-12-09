// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Fragment, type ReactElement, createElement as h, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from '../Dialog/Dialog.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { Banner, type BannerProps, BannerStack } from './Banner.tsx';
import { Notice, NoticeBar } from './Notice.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const kinds = (): (string | undefined)[] => [...document.querySelectorAll<HTMLElement>('[data-component="banner"]')].map((b) => b.dataset['kind']);

// words like 09 §3.8's, with no names in them
const actingFor = (): ReactElement => h(Banner, { key: 'a', kind: 'acting-for', children: 'You\'re running check-ins for a manager as their delegate until Wed 31 Mar 2027.' });
const onNotice = (): ReactElement => h(Banner, { key: 'n', kind: 'on-notice', children: 'Your admin access is paused while you\'re on notice. Your own records are unchanged.' });
const maintenance = (onDismiss = (): void => undefined): ReactElement =>
  h(Banner, { key: 'm', kind: 'planned-maintenance', onDismiss, children: 'Planned maintenance on Sat 12 Dec 2026, 23:00 to 23:30 IST. Save your work before then.' });
const environment = (): ReactElement => h(Banner, { key: 'e', kind: 'environment', 'data-flag': 'environment-only', children: 'Test environment' });
const hidden = (el: Element | null | undefined): boolean => el?.closest('[inert], [aria-hidden="true"]') != null;

describe('Banner (CMP-37) under the header', () => {
  it('shows the caller\'s words and action, with no live role, and passes data-* to its root', () => {
    render(h(Banner, {
      kind: 'guide-updated',
      'data-flag': 'x',
      onDismiss: () => undefined,
      action: h('a', { href: '/guide/changes' }, 'See what changed'),
      children: 'Your programme guide changed for this cycle.',
    }));
    const banner = document.querySelector<HTMLElement>('[data-component="banner"]');
    expect(banner?.dataset['flag']).toBe('x');
    expect(banner?.dataset['tone']).toBe('info');
    expect(banner?.querySelector('p [data-icon]')).toBeNull(); // information banners have no icon (11 §9.1)
    expect(banner?.closest('[role="alert"], [role="status"], [aria-live]')).toBeNull();
    expect(banner?.querySelector('[role="alert"], [role="status"], [aria-live]')).toBeNull();
    expect([...(banner?.querySelectorAll('a, button') ?? [])].map((n) => n.textContent)).toEqual(['See what changed', 'Dismiss']);
  });

  it('orders the stack: environment first and uncounted, then two in 09 §3.8\'s order; a third waits for a dismiss', () => {
    function Page(): ReactElement {
      const [dismissed, setDismissed] = useState(false);
      return h(BannerStack, null,
        maintenance(),
        dismissed ? null : h(Banner, { key: 'h', kind: 'hot-fix', onDismiss: () => setDismissed(true), children: 'The check-in guide was corrected on Wed 6 Jan 2027.' }),
        actingFor(),
        environment(),
      );
    }
    render(h(Page));
    expect(kinds()).toEqual(['environment', 'acting-for', 'hot-fix']);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Dismiss' })));
    expect(kinds()).toEqual(['environment', 'acting-for', 'planned-maintenance']);
  });

  it('renders nothing when no banner applies', () => {
    render(h(BannerStack, null, onNotice()));
    expect(kinds()).toEqual(['on-notice']);
    cleanup();
    render(h(BannerStack, null));
    expect(document.querySelector('[data-component="banner-stack"]')).toBeNull();
  });

  it('reads banners inside a Fragment, and throws for a wrapper component rather than dropping it', () => {
    render(h(BannerStack, null, h(Fragment, { key: 'f' }, maintenance(), environment()), actingFor()));
    expect(kinds()).toEqual(['environment', 'acting-for', 'planned-maintenance']);
    cleanup();

    function Wrapped(): ReactElement {
      return onNotice();
    }
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined); // React reports the throw too
    expect(() => render(h(BannerStack, null, h(Wrapped)))).toThrow('BannerStack takes Banner elements directly, or in a Fragment');
    expect(() => render(h(NoticeBar, null, 'The PMS is paused.'))).toThrow('NoticeBar takes Notice elements directly, or in a Fragment');
    quiet.mockRestore();
  });

  it('passes data-* values of any kind to the root, as JSX writes a bare attribute', () => {
    render(h(Banner, { kind: 'environment', 'data-flag': true, children: 'Test environment' }));
    expect(document.querySelector<HTMLElement>('[data-component="banner"]')?.dataset['flag']).toBe('true');
  });

  it('dismisses with a text button described by the banner\'s words, and puts focus on the page\'s h1', () => {
    const onDismiss = vi.fn();
    render(h('div', null, h(BannerStack, null, maintenance(onDismiss)), h('main', null, h('h1', null, 'My tasks'))));
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });
    expect(document.getElementById(dismiss.getAttribute('aria-describedby') ?? '')?.textContent).toMatch(/^Planned maintenance/);
    act(() => fireEvent.click(dismiss));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  });

  it('can\'t dismiss the banners 09 doesn\'t mark dismissible, and must for the ones it does', () => {
    // @ts-expect-error the environment banner is never dismissed (08 §A4.1a)
    const env: BannerProps = { kind: 'environment', onDismiss: () => undefined, children: 'x' };
    // @ts-expect-error a dismissible banner always offers Dismiss
    const hotfix: BannerProps = { kind: 'hot-fix', children: 'x' };
    expect([env.kind, hotfix.kind]).toEqual(['environment', 'hot-fix']);
  });
});

describe('NoticeBar (CMP-37, the bottom bar)', () => {
  const paused = (): ReactElement =>
    h(Notice, { key: 'p', kind: 'paused', action: h('button', null, 'Copy text'), children: 'The PMS is paused until 05:30 IST because it reached its daily usage limit.' });
  const network = (): ReactElement =>
    h(Notice, { key: 'n', kind: 'network', action: h('button', null, 'Try again'), children: 'We can\'t reach the PMS right now. Your text is still here.' });
  const readOnly = (): ReactElement => h(Notice, { key: 'r', kind: 'read-only', children: 'The PMS is read-only for maintenance.' });

  it('keeps both live regions from the start, and shows the most urgent notice: paused, as an alert', () => {
    const { rerender } = render(h(NoticeBar, null));
    const alert = screen.getByRole('alert');
    const status = screen.getByRole('status');
    expect([alert.textContent, status.textContent]).toEqual(['', '']);

    rerender(h(NoticeBar, null, network(), paused()));
    expect(screen.getByRole('alert')).toBe(alert);
    expect(alert.textContent).toBe('The PMS is paused until 05:30 IST because it reached its daily usage limit.Copy text');
    expect(status.textContent).toBe('');
    const notice = alert.querySelector<HTMLElement>('[data-component="notice"]');
    expect([notice?.dataset['tone'], notice?.querySelector('[data-icon]')?.getAttribute('data-icon')]).toEqual(['warning', 'error']);
  });

  it('replaces the notice whole when its kind changes, in the status region for read-only and network', () => {
    const { rerender } = render(h(NoticeBar, null, readOnly()));
    const status = screen.getByRole('status');
    const first = status.firstElementChild;
    expect([(first as HTMLElement | null)?.dataset['tone'], first?.querySelector('[data-icon]')]).toEqual(['info', null]);
    rerender(h(NoticeBar, null, network()));
    expect(status.firstElementChild).not.toBe(first);
    expect(status.textContent).toBe('We can\'t reach the PMS right now. Your text is still here.Try again');
    expect(screen.getByRole('alert').textContent).toBe('');
  });

  it('stays audible under a modal Dialog, whether the notice came before it or arrives while it is open', () => {
    const page = (notice: boolean): ReactElement => h('div', null,
      h('main', null, 'Page'),
      h(NoticeBar, null, notice ? paused() : null),
      h(Dialog, { variant: 'confirm', isOpen: true, title: 'Release 9 ratings?', actions: h('button', null, 'Cancel') }),
    );
    const { rerender } = render(page(false));
    expect(hidden(document.querySelector('main'))).toBe(true);
    rerender(page(true));
    const alert = screen.getByRole('alert');
    expect([hidden(alert), hidden(alert.firstElementChild)]).toEqual([false, false]);
    expect(alert.textContent).toMatch(/^The PMS is paused/);
  });

  it('writes its measured height to --dock-size on the root, and removes it when it leaves', () => {
    let measured: (() => void) | undefined;
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        measured = callback;
      }
      observe(): void {}
      disconnect(): void {}
    });
    const root = document.documentElement;
    const { rerender, unmount } = render(h(NoticeBar, null));
    expect(root.style.getPropertyValue('--dock-size')).toBe('0px'); // empty: AppShell's resting value

    rerender(h(NoticeBar, null, paused()));
    const dock = document.querySelector<HTMLElement>('[data-component="notice-bar"]');
    if (dock) dock.getBoundingClientRect = () => DOMRect.fromRect({ width: 1280, height: 68 });
    act(() => measured?.());
    expect(root.style.getPropertyValue('--dock-size')).toBe('68px');

    unmount();
    expect(root.style.getPropertyValue('--dock-size')).toBe('');
  });

  it('rises above a form\'s action bar by --dock-offset at every width (11 §11.7 rule 7, §11.17)', async () => {
    const rules = declarations(await moduleCss(new URL('./Banner.module.css', import.meta.url)), '.dock');
    expect(rules).toHaveLength(1); // no width overrides it
    expect(rules[0]).toMatch(/position:\s*fixed;[\s\S]*inset-block-end:\s*var\(--dock-offset, 0px\);/);
  });
});
