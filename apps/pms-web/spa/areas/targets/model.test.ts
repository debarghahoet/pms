// The pure parts the targets screens share: the query string, values and periods written for their unit, status, what a
// target takes today and who sees the team view.
import { describe, expect, it } from 'vitest';
import { target } from './testTarget.ts';
import { drawerView, formatValue, paceChip, periodEnded, periodWords, takesEntries, targetsAccess, targetsHref, targetsSearch, targetWords } from './model.ts';

describe('the query string', () => {
  it('keeps only the keys it knows, and a drawer mode only with a target', () => {
    expect(targetsSearch({ view: 'team', scope: 'past', dept: 'x', pace: 'behind', target: 't1', do: 'edit', extra: 1 })).toEqual({ view: 'team', scope: 'past', dept: 'x', pace: 'behind', target: 't1', do: 'edit' });
    expect(targetsSearch({ view: 'other', scope: 'current', pace: 'nope', do: 'edit' })).toEqual({ view: undefined, scope: undefined, dept: undefined, pace: undefined, target: undefined, do: undefined });
  });
  it('writes an address with the keys that are set, and none when none are', () => {
    expect(targetsHref({})).toBe('/targets');
    expect(targetsHref({ view: 'team', scope: 'past' }, { pace: 'behind', scope: undefined })).toBe('/targets?view=team&pace=behind');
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
