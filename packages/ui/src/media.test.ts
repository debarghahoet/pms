import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion } from './media.ts';

afterEach(() => vi.unstubAllGlobals());

describe('prefersReducedMotion', () => {
  it('follows the (prefers-reduced-motion: reduce) query', () => {
    const asked: string[] = [];
    vi.stubGlobal('window', { matchMedia: (query: string) => (asked.push(query), { matches: true }) });
    expect(prefersReducedMotion()).toBe(true);
    expect(asked).toEqual(['(prefers-reduced-motion: reduce)']);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('allows motion where the browser cannot say', () => {
    vi.stubGlobal('window', {});
    expect(prefersReducedMotion()).toBe(false);
  });
});
