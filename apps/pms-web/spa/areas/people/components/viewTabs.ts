import type { TabItem } from '@pms/ui';
import { PRODUCT } from '../../../routing/product.ts';
import { PEOPLE } from '../copy.ts';
import type { PeopleView } from '../model.ts';

/** The admin's views as tabs (Org tree appears on the pilot build): the page and its skeleton both draw them. */
export const VIEW_TABS: readonly TabItem[] = [
  { id: 'directory' satisfies PeopleView, label: PEOPLE.tabs.directory },
  { id: 'admin' satisfies PeopleView, label: PEOPLE.tabs.admin },
  { id: 'departments' satisfies PeopleView, label: PEOPLE.tabs.departments },
  ...(PRODUCT === 'pilot' ? [{ id: 'tree' satisfies PeopleView, label: PEOPLE.tabs.tree }] : []),
];
