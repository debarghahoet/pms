// @vitest-environment node
// The full product's People address: the pilot's org tree and its drawer keys are not accepted (this runs as the full build).
import { describe, expect, it } from 'vitest';
import { defaultDepartment, PEOPLE_VIEWS, peopleSearch } from './model.ts';

describe('the people address in the full product', () => {
  it('has three views, and reads ?view=tree as none', () => {
    expect(PEOPLE_VIEWS).toEqual(['directory', 'admin', 'departments']);
    expect(peopleSearch({ view: 'tree' }).view).toBeUndefined();
  });

  it('drops the pilot tree\'s drawer keys', () => {
    expect(peopleSearch({ pod: 'new', position: 'new', assign: 'x' })).toEqual(peopleSearch({}));
    expect('pod' in peopleSearch({ pod: 'new' })).toBe(false);
  });
});

describe('the department the tree opens on', () => {
  it('opens on the department with the most people, the first by name when they tie', () => {
    expect(defaultDepartment([{ peopleCount: 1 }, { peopleCount: 14 }, { peopleCount: 14 }, { peopleCount: 3 }])).toEqual({ peopleCount: 14 });
    expect(defaultDepartment([])).toBeUndefined();
    const list = [{ name: 'Leadership', peopleCount: 1 }, { name: 'Marketing', peopleCount: 6 }, { name: 'Product', peopleCount: 6 }];
    expect(defaultDepartment(list)?.name).toBe('Marketing');
  });
});
