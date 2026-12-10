// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TourCard, type TourCardProps } from './TourCard.tsx';
import { TOUR_LABELS } from './tourTypes.ts';

afterEach(cleanup);

const card = (extra: Partial<TourCardProps> = {}): ReactElement =>
  h(TourCard, {
    ref: null,
    labels: TOUR_LABELS,
    words: [
      { title: 'Your home', body: 'Everything that needs you is here.' },
      { title: 'Your goals', body: 'Objectives and key results live here.' },
      { title: 'Feedback', body: 'Ask for it, and give it.' },
    ],
    index: 1,
    placement: 'bottom',
    onSkip: () => undefined,
    onBack: () => undefined,
    onNext: () => undefined,
    ...extra,
  });

const press = (name: string): void => {
  act(() => void fireEvent.click(screen.getByRole('button', { name })));
};

describe('TourCard', () => {
  it('is a named, non-modal dialog that says where it is, in words, and has one heading', () => {
    render(card());
    const dialog = screen.getByRole('dialog', { name: TOUR_LABELS.region });
    expect(dialog.getAttribute('aria-modal')).toBe('false');
    expect(dialog.dataset['placement']).toBe('bottom');
    expect(dialog.textContent).toContain(TOUR_LABELS.step(2, 3));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Your goals'); // the other steps' headings are hidden
  });

  it('offers Skip, Back and Next from a middle step, each a real button that calls its own handler', () => {
    const onSkip = vi.fn();
    const onBack = vi.fn();
    const onNext = vi.fn();
    render(card({ onSkip, onBack, onNext }));
    press(TOUR_LABELS.skip);
    press(TOUR_LABELS.back);
    press(TOUR_LABELS.next);
    expect([onSkip, onBack, onNext].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('has no Back on the first step, and says Done instead of Next on the last', () => {
    render(card({ index: 0 }));
    expect(screen.queryByRole('button', { name: TOUR_LABELS.back })).toBeNull();
    cleanup();
    render(card({ index: 2 }));
    expect(screen.queryByRole('button', { name: TOUR_LABELS.next })).toBeNull();
    expect(screen.getByRole('button', { name: TOUR_LABELS.done })).toBeTruthy();
  });

  it('takes other words through its labels', () => {
    render(card({ labels: { ...TOUR_LABELS, region: 'Visite guidée', skip: 'Passer', step: (n, of) => `Étape ${String(n)} sur ${String(of)}` } }));
    expect(screen.getByRole('dialog', { name: 'Visite guidée' }).textContent).toContain('Étape 2 sur 3');
    expect(screen.getByRole('button', { name: 'Passer' })).toBeTruthy();
  });
});
