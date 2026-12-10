// The pure parts the targets screens share: the query string, values and periods written for their unit, status, what a
// target takes today and who sees the team view.
import { describe, expect, it } from 'vitest';
import { target } from './testTarget.ts';
import { drawerView, formatValue, isQuarter, overlapsQuarter, paceBarTone, paceChip, periodEnded, periodWords, takesEntries, quarterBounds, quarterLabel, quarterOf, quarterWindow, targetsAccess, targetsHref, targetsSearch, targetWords } from './model.ts';

describe('the query string', () => {
  it('keeps only the keys it knows, and a drawer mode only with a target', () => {
    expect(targetsSearch({ view: 'team', scope: 'archived', period: '2026-Q3', dept: 'x', pace: 'behind', target: 't1', do: 'edit', extra: 1 })).toEqual({ view: 'team', scope: 'archived', period: '2026-Q3', dept: 'x', pace: 'behind', target: 't1', do: 'edit' });
    expect(targetsSearch({ view: 'other', scope: 'current', pace: 'nope', do: 'edit' })).toEqual({ view: undefined, scope: undefined, period: undefined, dept: undefined, pace: undefined, target: undefined, do: undefined });
  });
  it('writes an address with the keys that are set, and none when none are', () => {
    expect(targetsHref({})).toBe('/targets');
    expect(targetsHref({ view: 'team', scope: 'archived' }, { pace: 'behind', scope: undefined })).toBe('/targets?view=team&pace=behind');
  });
});

describe('formatValue', () => {
  it('writes a value for its unit in the Indian format', () => {
    expect(formatValue('number', 12_345_678_000)).toBe('1,23,45,678');
    expect(formatValue('currency', 125_000_000)).toBe('₹1,25,000');
    expect(formatValue('currency', 12_500)).toBe('₹12.5');
    expect(formatValue('percent', 42_500)).toBe('42.5%');
    // an entry of 12 is stored as 12 000 thousandths and shown as 12; the same number stored unscaled would show as 0.01
    expect(formatValue('number', 12_000)).toBe('12');
    expect(formatValue('number', 12)).toBe('0.01');
  });
});

describe('status', () => {
  it("colours the achievement bar as its pace chip: green for Ahead and On pace, amber for Behind, the accent before there is a pace", () => {
    expect(paceBarTone('ahead')).toBe('positive');
    expect(paceBarTone('on_pace')).toBe('positive');
    expect(paceBarTone('behind')).toBe('warning');
    expect(paceBarTone(null)).toBe('accent');
  });

  it('gives each pace a word and a shape', () => {
    expect(paceChip('behind').label).toBe('Behind');
    expect(paceChip(null).label).toBe('Not started');
  });
});

describe('how a target is worded', () => {
  it('names its period with the first and last day, and the figure it is read against', () => {
    const one = target({});
    expect(periodWords(one)).toBe('December 2026 · Tue 1 Dec to Thu 31 Dec');
    expect(targetWords(one)).toBe('of 1,000');
    expect(targetWords(target({ unit: 'currency', targetValue: 125_000_000 }))).toBe('of ₹1,25,000');
  });
});

describe('what a target takes today', () => {
  it('takes an entry once its period has started, until it is archived, and late entries after it ends', () => {
    expect(takesEntries({ state: 'active', periodFrom: '2026-12-01' }, '2026-12-09')).toBe(true);
    expect(takesEntries({ state: 'active', periodFrom: '2026-12-09' }, '2026-12-09')).toBe(true);
    expect(takesEntries({ state: 'active', periodFrom: '2027-01-01' }, '2026-12-09')).toBe(false);
    expect(takesEntries({ state: 'archived', periodFrom: '2026-12-01' }, '2026-12-09')).toBe(false);
  });

  it('calls a period ended only after its last day', () => {
    expect(periodEnded({ periodTo: '2026-12-09' }, '2026-12-09')).toBe(false);
    expect(periodEnded({ periodTo: '2026-12-08' }, '2026-12-09')).toBe(true);
  });
});

describe('targetsAccess', () => {
  it('lets a manager or an admin see the team view, and only an admin the departments', () => {
    expect(targetsAccess([])).toEqual({ admin: false, manager: false });
    expect(targetsAccess(['workspace.manager'])).toEqual({ admin: false, manager: true });
    expect(targetsAccess(['workspace.admin'])).toEqual({ admin: true, manager: true });
  });
});

describe('targetsAccess', () => {
  it('lets a manager or an admin see the team view, and only an admin the departments', () => {
    expect(targetsAccess([])).toEqual({ admin: false, manager: false });
    expect(targetsAccess(['workspace.manager'])).toEqual({ admin: false, manager: true });
    expect(targetsAccess(['workspace.admin'])).toEqual({ admin: true, manager: true });
  });
});

describe('drawerView', () => {
  it('shows a form only when the person may use it on this target, and the details otherwise', () => {
    const can = { enter: true, edit: true };
    expect(drawerView('entry', can)).toBe('entry');
    expect(drawerView('edit', can)).toBe('edit');
    expect(drawerView(undefined, can)).toBe('details');
    expect(drawerView('entry', { enter: false, edit: true })).toBe('details');
    expect(drawerView('edit', { enter: true, edit: false })).toBe('details');
  });
});

describe('the quarter the list shows', () => {
  it('knows the quarter of a day, its days and its name, and offers a window of them ending a year ahead', () => {
    expect(quarterOf('2026-12-10')).toBe('2026-Q4');
    expect(quarterOf('2027-01-01')).toBe('2027-Q1');
    expect(quarterBounds('2026-Q1')).toEqual({ from: '2026-01-01', to: '2026-03-31' });
    expect(quarterBounds('2026-Q2')).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(quarterBounds('2026-Q3')).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(quarterBounds('2026-Q4')).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(quarterLabel('2026-Q4')).toBe('Q4 2026');
    const window = quarterWindow('2026-12-10');
    expect(window).toHaveLength(16);
    expect(window[0]).toBe('2024-Q1');
    expect(window.at(-1)).toBe('2027-Q4');
    expect(window.includes('2026-Q4')).toBe(true);
  });
  it('narrows to the targets that share a day with it, and knows a period that is exactly the quarter', () => {
    const half = { periodFrom: '2026-07-01', periodTo: '2026-12-31' };
    const month = { periodFrom: '2026-10-01', periodTo: '2026-10-31' };
    expect(overlapsQuarter(half, '2026-Q3')).toBe(true);
    expect(overlapsQuarter(half, '2026-Q4')).toBe(true);
    expect(overlapsQuarter(half, '2027-Q1')).toBe(false);
    expect(overlapsQuarter(month, '2026-Q3')).toBe(false);
    expect(isQuarter({ periodFrom: '2026-10-01', periodTo: '2026-12-31' }, '2026-Q4')).toBe(true);
    expect(isQuarter(half, '2026-Q4')).toBe(false);
  });
  it('reads only a well-formed quarter from the address', () => {
    expect(targetsSearch({ period: '2026-Q4' }).period).toBe('2026-Q4');
    expect(targetsSearch({ period: '2026-Q5' }).period).toBeUndefined();
    expect(targetsSearch({ period: 'soon' }).period).toBeUndefined();
  });
});
