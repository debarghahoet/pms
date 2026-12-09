// @vitest-environment happy-dom
// The figures over nothing: a count out of a total of zero shows the count alone, never "of 0" (ui-standards §4).
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { FEEDBACK } from './copy.ts';
import { FigureTiles } from './list/FigureTiles.tsx';
import type { Figures } from './list/figures.ts';

afterEach(cleanup);

const NONE: Figures = { toGive: 0, dueSoon: 0, overdue: 0, counts: { give: 0, about: 0, requested: 0, given: 0 }, aboutReleased: 0, responsesIn: 0, invitedIn: 0, inProgress: 0 };

describe('Feedback: figures over nothing', () => {
  it('shows the responses in without "of 0" when nothing was asked', () => {
    const { container } = render(createElement(FigureTiles, { figures: NONE, manager: true }));
    expect(container.textContent).not.toMatch(/\bof 0\b|\b0%/);
  });

  it('writes a count out of zero as the count alone', () => {
    expect(FEEDBACK.table.responsesText(0, 0)).toBe('0');
    expect(FEEDBACK.table.responsesText(2, 3)).toBe('2 of 3');
  });
});
