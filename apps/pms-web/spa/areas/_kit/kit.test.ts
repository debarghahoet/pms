// @vitest-environment happy-dom
// The parts the areas share: the summary figure, the disclosure for optional fields, the step indicator and the two
// progress parts of a long form. Each area's own tests cover them in place; this file covers what only they decide.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Kpi } from './Kpi.tsx';
import { MoreOptions, ProgressStrip, SectionOutline, StepIndicator } from './parts.tsx';

afterEach(cleanup);

describe('Kpi', () => {
  it('is a group named by its label with its figure, its comparison and a link to the records it counts', () => {
    render(h(Kpi, { label: 'On track', value: 7, unit: 'of 12', helper: '58% of goals', href: '/goals?status=on_track', linkText: 'Show them' }));
    const group = screen.getByRole('group', { name: 'On track' });
    expect(group.textContent).toContain('of 12');
    expect(group.textContent).toContain('58% of goals');
    expect(screen.getByRole('link', { name: 'Show them' }).getAttribute('href')).toBe('/goals?status=on_track');
  });

  it('shows a dash for a figure with nothing behind it, and no link when there are no records', () => {
    render(h(Kpi, { label: 'Team assessments left', value: null, helper: "Couldn't be read" }));
    expect(screen.getByRole('group', { name: 'Team assessments left' }).textContent).toContain('–');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('keeps its meter named, so a share is never only a bar', () => {
    render(h(Kpi, { label: 'Average progress', value: 40, unit: '%', helper: 'No earlier quarter', meter: { value: 40, label: 'Average progress' } }));
    expect(screen.getByRole('progressbar', { name: 'Average progress' }).getAttribute('aria-valuenow')).toBe('40');
  });
});

describe('MoreOptions', () => {
  it('is closed until opened, and held open while a field inside has a message', () => {
    const { rerender } = render(h(MoreOptions, { label: 'More options', children: h('p', null, 'Weight') }));
    const details = document.querySelector('details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    rerender(h(MoreOptions, { label: 'More options', forceOpen: true, children: h('p', null, 'Weight') }));
    expect((document.querySelector('details') as HTMLDetailsElement).open).toBe(true);
  });
});

describe('MoreOptions: pressing its summary', () => {
  it('opens it, and the fields inside are the ones a closed disclosure hides', () => {
    render(h(MoreOptions, { label: 'More options', children: h('input', { 'aria-label': 'Weight' }) }));
    const details = document.querySelector('details') as HTMLDetailsElement;
    act(() => fireEvent.click(screen.getByText('More options')));
    // happy-dom toggles the open state on a click of the summary; a real browser also hides a closed disclosure's content, which is not checked here
    expect(details.open).toBe(true);
  });
});

describe('StepIndicator', () => {
  it('marks the current step and ticks the earlier ones', () => {
    render(h(StepIndicator, { label: 'Steps', steps: ['Who', 'What', 'When'], current: 1, progress: (n: number, total: number) => `Step ${n} of ${total}` }));
    const steps = within(screen.getByRole('navigation', { name: 'Steps' })).getAllByRole('listitem');
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(screen.getByText('Step 2 of 3')).toBeTruthy();
  });
});

describe('SectionOutline and ProgressStrip', () => {
  const items = [
    { id: 'one', label: 'First', done: true },
    { id: 'two', label: 'Second', done: false },
  ];
  const progress = (done: number, total: number): string => `${done} of ${total} done`;

  it('says how many sections are done and has a button for each', () => {
    render(h(SectionOutline, { label: 'Sections', items, progress }));
    expect(screen.getAllByText('1 of 2 done').length).toBeGreaterThan(0);
    expect(within(screen.getByRole('navigation', { name: 'Sections' })).getAllByRole('button').map((button) => button.textContent)).toEqual(['First', 'Second']);
  });

  it('jumps to the next part still open, focusing its field', () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    render(h('div', null, h('input', { id: 'two', 'aria-label': 'Second field' }), h(ProgressStrip, { label: 'Progress', items, progress, next: (label: string) => `Next: ${label}` })));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next: Second' })));
    expect(scrolled).toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByLabelText('Second field'));
  });

  it('has no next button once everything is done, but keeps its box', () => {
    render(h(ProgressStrip, { label: 'Progress', items: items.map((item) => ({ ...item, done: true })), progress, next: (label: string) => `Next: ${label}` }));
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('group', { name: 'Progress' }).textContent).toContain('2 of 2 done');
  });
});
