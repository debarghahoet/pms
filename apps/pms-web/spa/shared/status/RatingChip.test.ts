// @vitest-environment happy-dom
import { PILOT_LEVELS } from '@pms/contracts/api';
import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { RatingChip, ratingOptions } from './RatingChip.tsx';

afterEach(cleanup);

describe('RatingChip', () => {
  it('shows each level as a read-only chip with its word, family and shape; only the top one is strong, with a star', () => {
    const seen = PILOT_LEVELS.map(({ level, label }) => {
      const { container, unmount } = render(h(RatingChip, { level }));
      const chip = container.querySelector('[data-component="status-chip"]') as HTMLElement;
      const row = [chip.textContent, chip.dataset['family'], chip.hasAttribute('data-strong'), chip.querySelector('svg') !== null];
      unmount();
      expect(row[0]).toBe(label);
      return row;
    });
    expect(seen).toEqual([
      ['Not started', 'idle', false, true],
      ['Off track', 'problem', false, true],
      ['On track', 'good', false, true],
      ['Beyond expectations', 'good', true, true],
    ]);
  });

  it('draws nothing for a level outside 1 to 4', () => {
    expect(render(h(RatingChip, { level: 9 })).container.innerHTML).toBe('');
  });

  it('gives the picker the same four options, by level, in the same families', () => {
    expect(ratingOptions.map((o) => [o.value, o.label, o.family, o.strong === true])).toEqual([
      ['1', 'Not started', 'idle', false],
      ['2', 'Off track', 'problem', false],
      ['3', 'On track', 'good', false],
      ['4', 'Beyond expectations', 'good', true],
    ]);
  });
});
