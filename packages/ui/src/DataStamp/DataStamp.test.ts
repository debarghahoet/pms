// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { DataStamp } from './DataStamp.tsx';

afterEach(cleanup);

const SYNC = { label: 'HR-system sync', dateTime: '2027-02-24T02:10+05:30', text: 'Wed 24 Feb 02:10 IST' };
const KPI = { label: 'last KPI import', dateTime: '2027-02-23T18:30+05:30', text: 'Tue 23 Feb 18:30 IST' };
const LOADED = { label: 'loaded', dateTime: '2027-02-24T09:41+05:30', text: '09:41 IST' };

const stamp = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="data-stamp"]')!;

describe('DataStamp (CMP-29)', () => {
  it('reads as UX-31\'s line, as one paragraph', () => {
    render(h(DataStamp, { parts: [SYNC, KPI, LOADED] }));
    expect(stamp().tagName).toBe('P');
    expect(stamp().textContent).toBe(
      'Data as of: HR-system sync Wed 24 Feb 02:10 IST · last KPI import Tue 23 Feb 18:30 IST · loaded 09:41 IST',
    );
  });

  it('marks every time as a machine-readable <time>', () => {
    render(h(DataStamp, { parts: [SYNC, LOADED] }));
    expect([...stamp().querySelectorAll('time')].map((t) => [t.getAttribute('datetime'), t.textContent])).toEqual([
      ['2027-02-24T02:10+05:30', 'Wed 24 Feb 02:10 IST'],
      ['2027-02-24T09:41+05:30', '09:41 IST'],
    ]);
  });

  it('says in words when the last sync failed (stale)', () => {
    render(h(DataStamp, { parts: [SYNC], stale: 'Showing results from Wed 3 Feb' }));
    expect(stamp().hasAttribute('data-stale')).toBe(true);
    expect(stamp().textContent).toBe('Data as of: HR-system sync Wed 24 Feb 02:10 IST · Showing results from Wed 3 Feb');
  });

  it('takes a summary\'s own wording (RT-09)', () => {
    render(h(DataStamp, { lead: 'Summary', parts: [{ label: 'built', dateTime: '2027-02-24T03:00+05:30', text: 'Wed 24 Feb 03:00 IST' }] }));
    expect(stamp().textContent).toBe('Summary built Wed 24 Feb 03:00 IST');
    expect(stamp().hasAttribute('data-stale')).toBe(false);
  });
});
