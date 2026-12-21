// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { moduleCss } from '../testing/moduleCss.ts';
import { StatusChoice, type StatusChoiceOption } from './StatusChoice.tsx';

afterEach(cleanup);

const OPTIONS: readonly StatusChoiceOption[] = [
  { value: '1', label: 'Not started', family: 'idle' },
  { value: '2', label: 'Off track', family: 'problem' },
  { value: '3', label: 'On track', family: 'good' },
  { value: '4', label: 'Beyond expectations', family: 'good', strong: true, glyph: 'star' },
];

function Harness({ start = null, errorMessage }: { start?: string | null; errorMessage?: string }) {
  const [value, setValue] = useState<string | null>(start);
  return h(StatusChoice, { label: 'Your rating', options: OPTIONS, value, onChange: setValue, ...(errorMessage === undefined ? {} : { errorMessage }) });
}

describe('StatusChoice', () => {
  it('is one radio group named by its label, with the four chips on view, each with its word and its family', () => {
    render(h(Harness));
    const group = screen.getByRole('radiogroup', { name: 'Your rating' });
    const chips = within(group).getAllByRole('radio');
    expect(chips.map((r) => r.closest('label')?.textContent)).toEqual(['Not started', 'Off track', 'On track', 'Beyond expectations']);
    const labels = chips.map((r) => r.closest('label') as HTMLElement);
    expect(labels.map((l) => l.dataset['family'])).toEqual(['idle', 'problem', 'good', 'good']);
    expect(labels.map((l) => l.hasAttribute('data-strong'))).toEqual([false, false, false, true]);
    expect(labels.every((l) => l.querySelector('svg') !== null)).toBe(true); // every chip has its glyph, so colour is never the only signal
    expect(chips.every((r) => !(r as HTMLInputElement).checked)).toBe(true);
  });

  it('picks with one press, and shows the chosen chip as selected', () => {
    render(h(Harness));
    fireEvent.click(screen.getByRole('radio', { name: 'On track' }));
    const checked = screen.getAllByRole('radio').filter((r) => (r as HTMLInputElement).checked);
    expect(checked.map((r) => r.closest('label')?.textContent)).toEqual(['On track']);
    expect(screen.getByRole('radio', { name: 'On track' }).closest('label')?.hasAttribute('data-selected')).toBe(true);
    expect(screen.getByRole('radio', { name: 'Off track' }).closest('label')?.hasAttribute('data-selected')).toBe(false);
  });

  it('moves and chooses with the arrow keys, from the chosen chip', () => {
    render(h(Harness, { start: '3' }));
    const current = screen.getByRole('radio', { name: 'On track' });
    current.focus();
    fireEvent.keyDown(current, { key: 'ArrowRight' });
    expect((screen.getByRole('radio', { name: 'Beyond expectations' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Beyond expectations' }), { key: 'ArrowLeft' });
    expect((screen.getByRole('radio', { name: 'On track' }) as HTMLInputElement).checked).toBe(true);
  });

  it('keeps every chip the same box when one is chosen: the same classes, and no inline size set', () => {
    render(h(Harness));
    const labels = screen.getAllByRole('radio').map((r) => r.closest('label') as HTMLElement);
    const before = labels.map((l) => [l.className.split(' ')[0], l.getAttribute('style')]);
    fireEvent.click(screen.getByRole('radio', { name: 'Beyond expectations' }));
    const after = labels.map((l) => [l.className.split(' ')[0], l.getAttribute('style')]);
    expect(after).toEqual(before);
    expect(new Set(before.map((b) => b[0])).size).toBe(1);
  });

  it('shows the error message under the group, as the group is invalid', () => {
    render(h(Harness, { errorMessage: 'Choose a rating.' }));
    expect(screen.getByRole('radiogroup').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Choose a rating.')).toBeTruthy();
  });

  // the layout cannot be measured in happy-dom: the stylesheet's rules for it are read
  describe('its stylesheet', () => {
    const css = () => moduleCss(new URL('./StatusChoice.module.css', import.meta.url));

    it('goes four across only where the longest word fits in every chip (four chips of 160 and three gaps of 8 is 664)', async () => {
      const source = await css();
      const widths = [...source.matchAll(/@container \(inline-size >= (\d+)px\)/g)].map((m) => Number(m[1]));
      expect(widths).toHaveLength(1);
      expect(widths[0]).toBeGreaterThanOrEqual(4 * 160 + 3 * 8);
    });

    it('fades a word that does not fit instead of cutting it', async () => {
      const source = await css();
      expect(source).toMatch(/\.text\s*{[^}]*mask-image: linear-gradient/);
      expect(source).not.toMatch(/text-overflow:\s*clip/);
    });

    it('marks the chosen chip in forced colours with an outline in the text colour and an underline, the strong chip too', async () => {
      const source = await css();
      const forced = source.slice(source.indexOf('@media (forced-colors: active)'));
      expect(forced).toMatch(/\.chip\[data-selected\],\s*\.chip\[data-selected\]\[data-strong\]\s*{[^}]*outline: var\(--size-focus-ring\) solid currentColor/);
      expect(forced).toMatch(/text-decoration-line: underline/);
    });
  });
});
