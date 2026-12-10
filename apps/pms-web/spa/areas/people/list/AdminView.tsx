// The people admin, for an admin: a table of everyone with their state and invitation, filters by department and state,
// and each row's actions. Admin only, so it is its own chunk (../lazy.ts).
import { Button, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { isViewingAs, useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { ViewAsDialog } from '../../../shared/viewAs/ViewAsDialog.tsx';
import { useWorkspace } from '../../../shared/workspace.ts';
import { refusalMessage } from '../errors.ts';
import { useSendTestEmail } from '../mutations.ts';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { FilterBar } from '../components/FilterBar.tsx';
import { Dash } from '../../_kit/dash.tsx';
import { PEOPLE, testEmailFailure } from '../copy.ts';
import { filtersOf, isFiltered, type PeopleSearch } from '../model.ts';
import { rosterQuery } from '../queries.ts';
import { adminColumns } from './adminColumns.tsx';
import { emptyCardOf } from './emptyCard.ts';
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
  /** The figures, between the toolbar and the table. */
  tiles?: ReactNode;
}

export function AdminView({ search, departments, setSearch, actions, personHref, onAdd, onAddMany, tiles }: AdminViewProps): ReactNode {
  const { api, session } = useWorkspace();
  const viewOnly = useViewOnly();
  const filters = filtersOf(search, true);
  const read = useQuery({ ...rosterQuery(api, filters), placeholderData: keepPreviousData });
  const list = usePeopleList(read, filters.page, setSearch);
  // "View as" is in each row's menu; its reason dialog is built once, for the person asked about
  const [viewing, setViewing] = useState<{ id: string; displayName: string } | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  const columns = adminColumns({
    actions,
    selfId: session.person.id,
    firstId: list.rows[0]?.id,
    onViewAs: isViewingAs(session)
      ? undefined
      : (person) => {
          setViewing(person);
          setViewOpen(true);
        },
  });
  const write = viewOnlyProps(viewOnly);
  const test = useSendTestEmail((result) => {
    const words = PEOPLE.admin.testEmail;
    if (result.result === 'sent') toast.success(words.sent, { description: words.sentHelp });
    else if (result.result === 'not_configured') toast.info(words.notConfigured, { description: words.notConfiguredHelp });
    else toast.error(words.failed, { description: testEmailFailure(result.step, result.code), duration: 15_000 });
  });
  const sendTest = (): void => {
    if (test.isPending) return;
    test.mutate(undefined, {
      onError: (error) => {
        const words = refusalMessage(error); // null when the shell already says it (no answer, a pause)
        if (words !== null) toast.error(PEOPLE.admin.testEmail.failed, { description: words });
      },
    });
  };
  const moreItems = [
    { id: 'test-email', label: PEOPLE.admin.testEmail.action, onAction: sendTest, ...(viewOnly ? { disabledReason: PEOPLE.viewOnly } : {}) },
  ];
  return (
    <Dash>
      <FilterBar
        label={PEOPLE.filters.adminLabel}
        q={filters.q}
        department={filters.department}
        state={filters.state}
        showState
        departments={departments}
        onChange={setSearch}
        actions={
          <Button data-tour="people.bulk" {...write} onPress={onAddMany}>
            {PEOPLE.admin.addMany}
          </Button>
        }
      />
      {tiles}
      <PeopleTable
        heading={PEOPLE.cards.admin}
        info={PEOPLE.cards.info.admin}
        caption={PEOPLE.admin.caption}
        columns={columns}
        list={list}
        rowKey={(p) => p.id}
        rowHref={(p) => personHref(p.id)}
        page={filters.page}
        onPage={(page) => setSearch({ page: page <= 1 ? undefined : page })}
        more={{ label: PEOPLE.cards.more, items: moreItems }}
        density="regular"
        empty={emptyCardOf({
          filtered: isFiltered(filters),
          noMatch: PEOPLE.admin.noMatch,
          empty: PEOPLE.admin.empty,
          onClear: () => setSearch({ q: undefined, department: undefined, state: undefined }),
          ...(viewOnly ? {} : { add: { label: PEOPLE.admin.add, onPress: onAdd } }),
        })}
      />
      {viewing === null ? null : <ViewAsDialog api={api} person={viewing} isOpen={viewOpen} onOpenChange={setViewOpen} />}
    </Dash>
  );
}
