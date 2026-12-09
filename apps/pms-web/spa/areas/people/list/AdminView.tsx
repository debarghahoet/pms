// The people admin, for an admin: a table of everyone with their state and invitation, filters by department and state,
// and each row's actions. Admin only, so it is its own chunk (../lazy.ts).
import { Button, toast } from '@pms/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { refusalMessage } from '../errors.ts';
import { useSendTestEmail } from '../mutations.ts';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { FilterBar } from '../components/FilterBar.tsx';
import { ViewStack } from '../components/frames.tsx';
import { PEOPLE, testEmailFailure } from '../copy.ts';
import { filtersOf, isFiltered, type PeopleSearch } from '../model.ts';
import { rosterQuery } from '../queries.ts';
import { adminColumns } from './adminColumns.tsx';
import { EmptyList } from './EmptyList.tsx';
import { PeopleTable } from './PeopleTable.tsx';
import { usePeopleList } from './usePeopleList.ts';

export interface AdminViewProps {
  search: PeopleSearch;
  departments: readonly { readonly id: string; readonly name: string }[];
  setSearch: (patch: Partial<PeopleSearch>) => void;
  personHref: (id: string) => string;
  actions: PersonActions;
  onAdd: () => void;
  onAddMany: () => void;
}

export function AdminView({ search, departments, setSearch, actions, personHref, onAdd, onAddMany }: AdminViewProps): ReactNode {
  const { api, session } = useWorkspace();
  const viewOnly = useViewOnly();
  const filters = filtersOf(search, true);
  const read = useQuery({ ...rosterQuery(api, filters), placeholderData: keepPreviousData });
  const list = usePeopleList(read, filters.page, setSearch);
  const columns = adminColumns({ actions, selfId: session.person.id, firstId: list.rows[0]?.id });
  const write = viewOnlyProps(viewOnly);
  const test = useSendTestEmail((result) => {
    const words = PEOPLE.admin.testEmail;
    if (result.result === 'sent') toast.success(words.sent, { description: words.sentHelp });
    else if (result.result === 'not_configured') toast.info(words.notConfigured, { description: words.notConfiguredHelp });
    else toast.error(words.failed, { description: testEmailFailure(result.step, result.code), duration: 15_000 });
  });
  const sendTest = (): void =>
    test.mutate(undefined, {
      onError: (error) => {
        const words = refusalMessage(error); // null when the shell already says it (no answer, a pause)
        if (words !== null) toast.error(PEOPLE.admin.testEmail.failed, { description: words });
      },
    });
  return (
    <ViewStack>
      <FilterBar
        label={PEOPLE.filters.adminLabel}
        q={filters.q}
        department={filters.department}
        state={filters.state}
        showState
        departments={departments}
        onChange={setSearch}
        end={
          <>
            <Button {...write} isPending={test.isPending} pendingLabel={PEOPLE.admin.testEmail.sending} onPress={sendTest}>
              {PEOPLE.admin.testEmail.action}
            </Button>
            <Button data-tour="people.bulk" {...write} onPress={onAddMany}>
              {PEOPLE.admin.addMany}
            </Button>
          </>
        }
      />
      <PeopleTable
        caption={PEOPLE.admin.caption}
        columns={columns}
        list={list}
        rowKey={(p) => p.id}
        rowHref={(p) => personHref(p.id)}
        page={filters.page}
        onPage={(page) => setSearch({ page: page <= 1 ? undefined : page })}
        density="control"
        empty={
          <EmptyList
            filtered={isFiltered(filters)}
            noMatch={PEOPLE.admin.noMatch}
            empty={PEOPLE.admin.empty}
            onClear={() => setSearch({ q: undefined, department: undefined, state: undefined })}
            add={{ label: PEOPLE.admin.add, onPress: onAdd, ...write }}
          />
        }
      />
    </ViewStack>
  );
}
