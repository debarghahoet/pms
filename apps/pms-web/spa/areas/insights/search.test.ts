// The page's URL: the keys it keeps, and the links it writes.
import { describe, expect, it } from 'vitest';
import { insightsHref, insightsSearch } from './search.ts';

describe('the URL', () => {
  it('keeps only keys it knows, and never two overlays', () => {
    expect(insightsSearch({ tab: 'people', sort: 'goals', dir: 'desc', figure: 'goals_stale', person: 'x', nonsense: 1 })).toEqual({
      tab: 'people',
      department: undefined,
      sort: 'goals',
      dir: 'desc',
      figure: 'goals_stale',
      person: undefined,
    });
    expect(insightsSearch({ tab: 'nope', figure: 'nope', person: 'p' })).toMatchObject({ tab: undefined, figure: undefined, person: 'p' });
  });

  it('drops a department that is not an id, which the API would only refuse', () => {
    const id = '0f1e2d3c-4b5a-4968-8776-655443322110';
    expect(insightsSearch({ department: id }).department).toBe(id);
    expect(insightsSearch({ department: 'tech' }).department).toBeUndefined();
    expect(insightsSearch({ department: '' }).department).toBeUndefined();
  });

  it('writes a link with the keys that are set', () => {
    expect(insightsHref({ tab: 'people', sort: 'goals' }, { figure: 'goals_stale' })).toBe('/insights?tab=people&sort=goals&figure=goals_stale');
    expect(insightsHref({}, {})).toBe('/insights');
  });
});
