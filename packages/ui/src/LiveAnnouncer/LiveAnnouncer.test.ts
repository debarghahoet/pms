// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANNOUNCE_CLEAR_MS, ANNOUNCE_DEDUPE_MS, ANNOUNCE_FIRST_DELAY_MS, LiveAnnouncer, announce, mountAnnouncer, unmountAnnouncer,
} from './LiveAnnouncer.tsx';

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  vi.useRealTimers();
});

const said = (p: 'polite' | 'assertive'): string[] =>
  [...document.querySelectorAll(`[data-politeness="${p}"] > div`)].map((n) => n.textContent ?? '');

describe('LiveAnnouncer (CMP-19)', () => {
  it('mounts two visually hidden live regions, polite and assertive, from the shell', () => {
    render(h(LiveAnnouncer));
    const root = document.querySelector<HTMLElement>('[data-component="live-announcer"]');
    expect(root?.parentElement).toBe(document.body);
    expect([...root!.children].map((r) => [r.getAttribute('role'), r.getAttribute('aria-live')])).toEqual([
      ['log', 'polite'],
      ['log', 'assertive'],
    ]);
    expect(root!.style.position).toBe('absolute');
    expect(root!.style.clipPath).toBe('inset(50%)');
    expect(root!.style.width).toBe('1px');
  });

  it('speaks at once when mounted, and the region keeps the words until they are cleared', () => {
    mountAnnouncer();
    announce('Saved at 10:41 IST');
    expect(said('polite')).toEqual(['Saved at 10:41 IST']);
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    expect(said('polite')).toEqual([]);
  });

  it('creates the regions on demand, and waits before the first words so they are not missed', () => {
    announce('Copied');
    expect(said('polite')).toEqual([]);
    vi.advanceTimersByTime(ANNOUNCE_FIRST_DELAY_MS);
    expect(said('polite')).toEqual(['Copied']);
  });

  it('says a repeated message once within a second, and again after it', () => {
    mountAnnouncer();
    announce('Copied');
    vi.advanceTimersByTime(ANNOUNCE_DEDUPE_MS - 1);
    announce('Copied');
    expect(said('polite')).toEqual(['Copied']);
    vi.advanceTimersByTime(1);
    announce('Copied');
    expect(said('polite')).toEqual(['Copied', 'Copied']); // a new node: an addition, so it is spoken
  });

  it('does not de-duplicate different messages, or the same words at another politeness', () => {
    mountAnnouncer();
    announce('12 results');
    announce('13 results');
    announce('13 results', 'assertive');
    expect(said('polite')).toEqual(['12 results', '13 results']);
    expect(said('assertive')).toEqual(['13 results']);
  });

  it('ignores empty messages', () => {
    mountAnnouncer();
    announce('   ');
    expect(said('polite')).toEqual([]);
  });

  it('never moves focus', () => {
    vi.useRealTimers();
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    announce('Saved');
    mountAnnouncer();
    announce('Saved again');
    expect(document.activeElement).toBe(input);
    input.remove();
  });
});
