// The page's views: for an admin, three tabs in the address (Directory, People admin, Departments; the pilot adds Org tree); for everyone else, the
// directory alone. The admin's views are lazy, each behind a skeleton in its own boxes.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Tabs } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, Suspense } from 'react';
import { PRODUCT } from '../../../routing/product.ts';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { ListSkeleton } from '../components/ListSkeleton.tsx';
import { VIEW_TABS } from '../components/viewTabs.ts';
import { PEOPLE } from '../copy.ts';
import { AdminView, DepartmentsView, OrgTreeView } from '../lazy.ts';
import { filtersOf, hrefWith, type PeopleSearch, type PeopleView } from '../model.ts';
import { OrgTreeSkeleton } from '../tree/OrgTreeSkeleton.tsx';
import { DirectoryView } from './DirectoryView.tsx';

export interface PeopleViewsProps {
  admin: boolean;
  view: PeopleView;
  search: PeopleSearch;
  departments: readonly WsPeopleDepartment[];
  setSearch: (patch: Partial<PeopleSearch>) => void;
  personHref: (id: string) => string;
  actions: PersonActions;
  /** An admin's figures, shown in the directory and the people admin; none for anyone else. */
  tiles?: ReactNode;
}

/** The body of the view the address names. */
function ViewBody({ admin, view, search, departments, setSearch, personHref, actions, tiles }: PeopleViewsProps): ReactNode {
  if (admin && view === 'admin') {
    return (
      <Suspense fallback={<ListSkeleton view="admin" filters={filtersOf(search, true)} tiles={tiles} />}>
        <AdminView search={search} departments={departments} setSearch={setSearch} personHref={personHref} actions={actions} tiles={tiles} />
      </Suspense>
    );
  }
  if (admin && view === 'departments') {
    return (
      <Suspense fallback={<ListSkeleton view="departments" filters={filtersOf({}, false)} />}>
        <DepartmentsView departments={departments} peopleHref={(id) => hrefWith({}, { department: id })} editHref={(id) => hrefWith({ view: 'departments' }, { dept: id })} />
      </Suspense>
    );
  }
  if (PRODUCT === 'pilot' && admin && view === 'tree') {
    return (
      <Suspense fallback={<OrgTreeSkeleton departments={departments} selected={search.dept} />}>
        <OrgTreeView departments={departments} search={search} setSearch={setSearch} />
      </Suspense>
    );
  }
  return <DirectoryView search={search} departments={departments} setSearch={setSearch} personHref={personHref} admin={admin} tiles={tiles} />;
}

export function PeopleViews(props: PeopleViewsProps): ReactNode {
  const router = useRouter();
  if (!props.admin) return <ViewBody {...props} />;
  return (
    <Tabs
      tour="people.views"
      aria-label={PEOPLE.tabs.label}
      selectedKey={props.view}
      onSelectionChange={(key) =>
        void router.navigate({
          to: '.',
          search: (prev: Record<string, unknown>): Record<string, unknown> => ({ ...prev, view: key === 'directory' ? undefined : key, q: undefined, department: undefined, state: undefined, page: undefined, dept: undefined }),
        })
      }
      tabs={VIEW_TABS}
    >
      <ViewBody {...props} />
    </Tabs>
  );
}
