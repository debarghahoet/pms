// @vitest-environment happy-dom
import { cleanup, render, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { GoalStatusBars } from './GoalStatusBars.tsx';

afterEach(cleanup);

describe('GoalStatusBars (Goals by status on Team and Insights, O-02b)', () => {
  it('is the kit bar list: a label, a bar and the count for each status, in the status\'s colour family from the state map', () => {
    const { container } = render(h(GoalStatusBars, { label: 'Active goals by status', labels: { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' }, counts: { onTrack: 5, atRisk: 2, offTrack: 1 } }));
    expect(container.querySelector('[data-component="bar-list"]')).not.toBeNull();
    const rows = within(container).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['On track5', 'At risk2', 'Off track1']);
    expect(rows.map((row) => row.getAttribute('data-family'))).toEqual(['good', 'attention', 'problem']);
  });
});
