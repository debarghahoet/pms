// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { SummaryList } from './SummaryList.tsx';

afterEach(cleanup);

const groups = (): string[][] =>
  [...document.querySelectorAll('dl > div')].map((g) => [...g.children].map((c) => `${c.tagName.toLowerCase()}:${c.textContent}`));

describe('SummaryList (CMP-30)', () => {
  it('renders rows as one <dl>, each term and its value grouped and read together', () => {
    render(h(SummaryList, {
      items: [
        { term: 'Programme', value: 'Synthetic growth check-ins' },
        { term: 'Period', value: 'February 2027' },
      ],
    }));
    const dl = document.querySelector('dl');
    expect(dl?.getAttribute('data-component')).toBe('summary-list');
    expect(dl?.getAttribute('data-variant')).toBe('rows');
    expect(groups()).toEqual([
      ['dt:Programme', 'dd:Synthetic growth check-ins'],
      ['dt:Period', 'dd:February 2027'],
    ]);
  });

  it('shows "None yet" for an empty value, and marks it so it reads as muted', () => {
    render(h(SummaryList, { items: [{ term: 'Last check-in', value: null }, { term: 'Notes', value: '' }] }));
    expect(groups()).toEqual([['dt:Last check-in', 'dd:None yet'], ['dt:Notes', 'dd:None yet']]);
    expect(document.querySelectorAll('dd[data-empty]').length).toBe(2);
  });

  it('keeps a zero: 0 is a value, not an empty one', () => {
    render(h(SummaryList, { variant: 'tiles', items: [{ term: 'Overdue', value: 0 }] }));
    expect(groups()).toEqual([['dt:Overdue', 'dd:0']]);
    expect(document.querySelector('dd[data-empty]')).toBeNull();
  });

  it('adds the one-sentence help as a second description of the same term', () => {
    render(h(SummaryList, {
      variant: 'tiles',
      items: [{ term: 'Open tasks', value: '1,234', help: 'Tasks assigned to your team that are not yet submitted.' }],
    }));
    expect(document.querySelector('dl')?.getAttribute('data-variant')).toBe('tiles');
    expect(groups()).toEqual([['dt:Open tasks', 'dd:1,234', 'dd:Tasks assigned to your team that are not yet submitted.']]);
  });

  it('takes the empty wording from the caller where 09 words it differently', () => {
    render(h(SummaryList, { items: [{ term: 'Delegate', value: undefined }], emptyValue: 'Not set' }));
    expect(screen.getByText('Not set').tagName).toBe('DD');
  });

  it('renders long text in full: nothing is cut', () => {
    const long = 'A deliberately long synthetic value that must wrap onto several lines at 320 px rather than be truncated';
    render(h(SummaryList, { items: [{ term: 'Reason', value: long }] }));
    expect(screen.getByText(long).textContent).toBe(long);
  });
});
