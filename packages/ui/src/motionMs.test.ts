// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { motionTokenMs, timeToMs } from './motionMs.ts';

afterEach(() => document.documentElement.removeAttribute('style'));

describe('timeToMs', () => {
  it('reads the computed form of a token (".16s", what a browser gives for --motion-base), a decimal in seconds and milliseconds', () => {
    expect(timeToMs('.16s')).toBe(160);
    expect(timeToMs('0.2s')).toBe(200);
    expect(timeToMs('160ms')).toBe(160);
    expect(timeToMs(' 120ms ')).toBe(120);
    expect(timeToMs('0s')).toBe(0);
    expect(timeToMs('0ms')).toBe(0);
  });

  it('is NaN for what is not a time, so a caller reads it as no motion', () => {
    for (const raw of ['', 'fast', '160', '1x', 's']) expect(timeToMs(raw), raw).toBeNaN();
  });
});

describe('motionTokenMs', () => {
  it('reads a --motion-* token in force on the page, in either spelling', () => {
    document.documentElement.style.setProperty('--motion-base', '.16s');
    document.documentElement.style.setProperty('--motion-fast', '120ms');
    expect(motionTokenMs('--motion-base')).toBe(160);
    expect(motionTokenMs('--motion-fast')).toBe(120);
  });

  it('is NaN for a token that is not there', () => {
    expect(motionTokenMs('--motion-none')).toBeNaN();
  });
});
