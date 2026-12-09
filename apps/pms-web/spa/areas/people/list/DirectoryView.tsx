// The directory, for everyone: a search and a department filter above a table of people, each row a link to the person's
// details. It reads names, designations, departments and managers, and no address.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { FilterBar } from '../components/FilterBar.tsx';
import { Dash } from '../../_kit/dash.tsx';
import { PEOPLE } from '../copy.ts';
import { filtersOf, isFiltered, type PeopleSearch } from '../model.ts';
import { directoryQuery } from '../queries.ts';
import { DIRECTORY_COLUMNS } from './directoryColumns.tsx';
import { EmptyList } from './EmptyList.tsx';
import { PeopleTable } from './PeopleTable.tsx';
import { usePeopleList } from './usePeopleList.ts';

export interface DirectoryViewProps {
  search: PeopleSearch;
  departments: readonly { readonly id: string; readonly name: string }[];
  /** Changes keys of the address in place (a filter, a page); the page goes back to the first. */
  setSearch: (patch: Partial<PeopleSearch>) => void;
  /** The address of a person's details over the list. */
  personHref: (id: string) => string;
  admin: boolean;
  /** Opens the add drawer: the one thing to do in an empty directory, for an admin. */
  onAdd: () => void;
  /** An admin's figures, between the toolbar and the table. */
  tiles?: ReactNode;
}

export function DirectoryView({ search, departments, setSearch, personHref, admin, onAdd, tiles }: DirectoryViewProps): ReactNode {
  const { api } = useWorkspace();
  const viewOnly = useViewOnly();
  const filters = filtersOf(search, false);
  const read = useQuery({ ...directoryQuery(api, filters), placeholderData: keepPreviousData });
  const list = usePeopleList(read, filters.page, setSearch);
  const toPage = (page: number): void => setSearch({ page: page <= 1 ? undefined : page });
  return (
    <Dash>
      {/* for someone who cannot add people, the page's one thing to do is to find one: the tours point at the search */}
      <div data-tour={admin ? undefined : 'people.views'}>
        <FilterBar label={PEOPLE.filters.label} q={filters.q} department={filters.department} departments={departments} onChange={setSearch} searchTour={admin ? undefined : 'people.primary'} />
      </div>
      {tiles}
      <PeopleTable
        heading={PEOPLE.cards.directory}
        caption={PEOPLE.directory.caption}
        columns={DIRECTORY_COLUMNS}
        list={list}
        rowKey={(p) => p.id}
        rowHref={(p) => personHref(p.id)}
        page={filters.page}
        onPage={toPage}
        empty={
          <EmptyList
            filtered={isFiltered(filters)}
            noMatch={PEOPLE.directory.noMatch}
            empty={{ title: PEOPLE.directory.empty.title, body: admin ? PEOPLE.directory.empty.admin : PEOPLE.directory.empty.other }}
            onClear={() => setSearch({ q: undefined, department: undefined, state: undefined })}
            {...(admin ? { add: { label: PEOPLE.admin.add, onPress: onAdd, ...viewOnlyProps(viewOnly) } } : {})}
          />
        }
      />
    </Dash>
  );
}
