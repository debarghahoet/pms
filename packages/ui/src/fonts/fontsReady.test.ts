import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontsReady } from './fontsReady.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fontsReady', () => {
  it('resolves at once where there is no document or no font loading API', async () => {
    await expect(fontsReady()).resolves.toBeUndefined();
    vi.stubGlobal('document', {});
    await expect(fontsReady()).resolves.toBeUndefined();
  });

  it('waits for both faces: the Latin file and the Latin extended file for the rupee sign', async () => {
    const loads: Array<{ query: string; text: string; done: () => void }> = [];
    vi.stubGlobal('document', {
      fonts: {
        load: (query: string, text: string) => new Promise<void>((done) => loads.push({ query, text, done })),
      },
    });
    let ready = false;
    void fontsReady().then(() => (ready = true));
    expect(loads.map((l) => l.text)).toEqual([' ', '₹']);
    expect(loads.every((l) => l.query === '400 1em Manrope')).toBe(true);
    loads[0]?.done();
    await Promise.resolve();
    await Promise.resolve();
    expect(ready).toBe(false);
    loads[1]?.done();
    await vi.waitFor(() => expect(ready).toBe(true));
  });

  it('treats a face that fails to load as settled, and a face that never comes as settled after the bound', async () => {
    vi.stubGlobal('document', { fonts: { load: () => Promise.reject(new Error('network')) } });
    await expect(fontsReady()).resolves.toBeUndefined();

    vi.useFakeTimers();
    vi.stubGlobal('document', { fonts: { load: () => new Promise<never>(() => undefined) } });
    let ready = false;
    void fontsReady(1000).then(() => (ready = true));
    await vi.advanceTimersByTimeAsync(999);
    expect(ready).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(ready).toBe(true);
  });
});
