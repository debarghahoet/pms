// The people area's chunk: the page (`/people`) with its directory, its admin table and its departments, and a person's
// own page (`/people/<id>`). The views are tabs in the address (`?view=`), the filters and the page are in it too, and
// every overlay (a person's details, the add and edit drawers, the department dialog) has a key of its own, so any state
// of the page can be bookmarked, shared and returned to with Back.
import { type WsPeopleAdminRow, type WsPeopleCard } from '@pms/contracts/api';
import { Button, Card, cx, DataTable, type DataTableColumn, EmptyState, Menu, StatusChip, Tabs } from '@pms/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useEffect, useRef } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, ViewAsButton, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { type ActionTarget, usePersonActions } from './actions.tsx';
import { BulkDrawer } from './bulk.tsx';
import { PEOPLE } from './copy.ts';
import { DepartmentDialog, DepartmentsView } from './departments.tsx';
import { invitationWords, PersonBody, PersonDrawer } from './details.tsx';
import { AddPersonDrawer, EditPersonDrawer } from './forms.tsx';
import { filtersOf, isFiltered, type PeopleSearch, type PeopleView } from './model.ts';
import { FilterBar, hrefWith, ListFailed, Pager, PersonCell, StateChip, Tiles } from './parts.tsx';
import { directoryQuery, PAGE_SIZE, personAdminQuery, rosterQuery } from './queries.ts';
import styles from './people.module.css';

const peopleApi = getRouteApi('/signed-in/people');
const personApi = getRouteApi('/signed-in/people/$id');

const asTarget = (row: WsPeopleAdminRow): ActionTarget => ({ id: row.id, displayName: row.displayName, state: row.state, isAdmin: row.isAdmin });

// ---------------------------------------------------------------------------------------------------------------
// The page

export function PeoplePage(): ReactNode {
  const { data, outOfDate } = peopleApi.useLoaderData();
  const search = peopleApi.useSearch();
  const router = useRouter();
  const { api, session } = useWorkspace();
  const viewOnly = useViewOnly();
  const admin = session.capabilities.includes('workspace.admin');

  const person = useSearchOverlay('person');
  const edit = useSearchOverlay('edit');
  const add = useSearchOverlay('add');
  const dept = useSearchOverlay('dept');

  /** Changes keys of the address in place (a filter, a page): the history keeps one entry, so Back leaves the page. */
  const setSearch = (patch: Partial<PeopleSearch>): void =>
    void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, page: undefined, ...patch }), replace: true });
  /** Opens one thing over the list as a new entry, so Back closes it. */
  const openEdit = (id: string): void =>
    void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, person: undefined, edit: id }) });
  const actions = usePersonActions({ onEdit: openEdit });
  // the figures above the views count everyone, whatever the table below is filtered to; its key is the admin table's own first page
  const totals = useQuery({ ...rosterQuery(api, filtersOf({}, true)), enabled: admin });

  if (data === null) {
    return (
      <Page title={PEOPLE.title}>
        <PageError>{PEOPLE.failed}</PageError>
      </Page>
    );
  }
  const departments = data.items;
  const view: PeopleView = admin ? (search.view ?? 'directory') : 'directory';

  // one overlay at a time: the add drawer first, then an edit, then a person's details, then the department dialog
  const addOpen = admin && (search.add === 'one' || search.add === 'many');
  const editId = admin && !addOpen ? edit.value : undefined;
  const detailsOpen = !addOpen && editId === undefined && person.value !== undefined;
  const deptValue = admin && !addOpen && editId === undefined && !detailsOpen ? dept.value : undefined;
  const personHref = (id: string): string => hrefWith(search, { person: id, edit: undefined, add: undefined });

  const body = (key: string): ReactNode => {
    if (key === 'admin' && admin) return <AdminView search={search} departments={departments} setSearch={setSearch} actions={actions} personHref={personHref} onAdd={() => add.open('one')} onAddMany={() => add.open('many')} />;
    if (key === 'departments' && admin) {
      return <DepartmentsView departments={departments} peopleHref={(id) => hrefWith({}, { department: id })} onAdd={() => dept.open('new')} onEdit={(id) => dept.open(id)} />;
    }
    return <DirectoryView search={search} departments={departments} setSearch={setSearch} personHref={personHref} admin={admin} onAdd={() => add.open('one')} />;
  };

  return (
    <Page
      title={PEOPLE.title}
      actions={
        admin ? (
          <Button variant="primary" data-tour="people.primary" {...viewOnlyProps(viewOnly)} onPress={() => add.open('one')}>
            {PEOPLE.admin.add}
          </Button>
        ) : null
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      {admin ? <Tiles roster={totals.data} departments={departments} search={search} /> : null}
      {admin ? (
        <div data-tour="people.views">
          <Tabs
            aria-label={PEOPLE.tabs.label}
            selectedKey={view}
            onSelectionChange={(key) =>
              void router.navigate({
                to: '.',
                search: (prev: Record<string, unknown>): Record<string, unknown> => ({ ...prev, view: key === 'directory' ? undefined : key, q: undefined, department: undefined, state: undefined, page: undefined }),
              })
            }
            tabs={[
              { id: 'directory', label: PEOPLE.tabs.directory },
              { id: 'admin', label: PEOPLE.tabs.admin },
              { id: 'departments', label: PEOPLE.tabs.departments },
            ]}
          >
            {body}
          </Tabs>
        </div>
      ) : (
        body('directory')
      )}

      <PersonDrawer
        id={detailsOpen ? person.value : undefined}
        isOpen={detailsOpen}
        isAdmin={admin}
        actions={actions}
        onEdit={openEdit}
        hrefOf={personHref}
        onOpenChange={person.onOpenChange}
      />
      <AddPersonDrawer isOpen={addOpen && search.add === 'one'} departments={departments} onClose={add.close} />
      <BulkDrawer isOpen={addOpen && search.add === 'many'} departments={departments} onClose={add.close} />
      <EditPersonDrawer id={editId} departments={departments} onClose={edit.close} />
      <DepartmentDialog value={deptValue} departments={departments} onClose={dept.close} />
      {actions.dialogs}
    </Page>
  );
}

/**
 * A page past the end of the list (people left since, or an old bookmark) steps back to the last page that has rows,
 * rather than saying there is nobody. `total` is undefined while the list is read.
 */
function useLastPage(total: number | undefined, page: number, setSearch: (patch: Partial<PeopleSearch>) => void): void {
  const latest = useRef(setSearch); // new on each render: the effect calls the latest, and is not restarted by it
  latest.current = setSearch;
  useEffect(() => {
    if (total === undefined || page <= 1) return;
    const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page > last) latest.current({ page: last <= 1 ? undefined : last });
  }, [total, page]);
}

// ---------------------------------------------------------------------------------------------------------------
// The directory (everyone)

interface ViewProps {
  search: PeopleSearch;
  departments: readonly { readonly id: string; readonly name: string }[];
  setSearch: (patch: Partial<PeopleSearch>) => void;
  personHref: (id: string) => string;
}

function DirectoryView({ search, departments, setSearch, personHref, admin, onAdd }: ViewProps & { admin: boolean; onAdd: () => void }): ReactNode {
  const { api } = useWorkspace();
  const viewOnly = useViewOnly();
  const filters = filtersOf(search, false);
  const read = useQuery({ ...directoryQuery(api, filters), placeholderData: keepPreviousData });
  const rows = read.data?.items ?? [];
  const total = read.data?.total ?? 0;
  useLastPage(read.isPlaceholderData ? undefined : read.data?.total, filters.page, setSearch);

  const columns: DataTableColumn<WsPeopleCard>[] = [
    { id: 'person', header: PEOPLE.directory.columns.person, cell: (p) => <PersonCell name={p.displayName} />, width: '30%' },
    { id: 'designation', header: PEOPLE.directory.columns.designation, cell: (p) => <span className={styles.text}>{p.designation ?? PEOPLE.noDesignation}</span> },
    { id: 'department', header: PEOPLE.directory.columns.department, cell: (p) => <span className={styles.text}>{p.department?.name ?? PEOPLE.noDepartment}</span> },
    { id: 'manager', header: PEOPLE.directory.columns.manager, cell: (p) => <span className={styles.text}>{p.manager?.displayName ?? PEOPLE.noManager}</span> },
  ];

  const filtered = isFiltered(filters);
  const clear = (): void => setSearch({ q: undefined, department: undefined, state: undefined });
  const empty = filtered ? (
    <EmptyState
      title={PEOPLE.directory.noMatch.title}
      headingLevel={3}
      reserveRows={5}
      action={
        <Button variant="primary" onPress={clear}>
          {PEOPLE.filters.clear}
        </Button>
      }
    >
      {PEOPLE.directory.noMatch.body}
    </EmptyState>
  ) : (
    <EmptyState
      title={PEOPLE.directory.empty.title}
      headingLevel={3}
      reserveRows={5}
      action={
        admin ? (
          <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={onAdd}>
            {PEOPLE.admin.add}
          </Button>
        ) : null
      }
    >
      {admin ? PEOPLE.directory.empty.admin : PEOPLE.directory.empty.other}
    </EmptyState>
  );

  return (
    <div className={styles.stack}>
      {/* for someone who cannot add people, the page's one thing to do is to find one: the tours point at the search */}
      <div data-tour={admin ? undefined : 'people.views'}>
        <FilterBar
          label={PEOPLE.filters.label}
          q={filters.q}
          department={filters.department}
          departments={departments}
          onChange={setSearch}
          searchTour={admin ? undefined : 'people.primary'}
        />
      </div>
      <div data-tour="people.list" className={cx(styles.listBox, 'motion-rise')}>
        {read.isError && read.data === undefined ? (
          <ListFailed onRetry={() => void read.refetch()} />
        ) : (
          <DataTable
            caption={PEOPLE.directory.caption}
            columns={columns}
            rows={rows}
            rowKey={(p) => p.id}
            rowHref={(p) => personHref(p.id)}
            loading={read.isPending}
            empty={empty}
          />
        )}
      </div>
      <Pager page={filters.page} pageSize={PAGE_SIZE} total={total} onPage={(page) => setSearch({ page: page <= 1 ? undefined : page })} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// The admin table

interface AdminViewProps extends ViewProps {
  actions: ReturnType<typeof usePersonActions>;
  onAdd: () => void;
  onAddMany: () => void;
}

function AdminView({ search, departments, setSearch, actions, personHref, onAdd, onAddMany }: AdminViewProps): ReactNode {
  const { api, session } = useWorkspace();
  const viewOnly = useViewOnly();
  const filters = filtersOf(search, true);
  const read = useQuery({ ...rosterQuery(api, filters), placeholderData: keepPreviousData });
  const rows = read.data?.items ?? [];
  const total = read.data?.total ?? 0;
  useLastPage(read.isPlaceholderData ? undefined : read.data?.total, filters.page, setSearch);

  const columns: DataTableColumn<WsPeopleAdminRow>[] = [
    { id: 'person', header: PEOPLE.admin.columns.person, cell: (p) => <PersonCell name={p.displayName} line={p.workEmail} />, width: '34%' },
    { id: 'department', header: PEOPLE.admin.columns.department, cell: (p) => <span className={styles.text}>{p.department?.name ?? PEOPLE.noDepartment}</span> },
    { id: 'manager', header: PEOPLE.admin.columns.manager, cell: (p) => <span className={styles.text}>{p.manager?.displayName ?? PEOPLE.noManager}</span> },
    {
      id: 'state',
      header: PEOPLE.admin.columns.state,
      cell: (p) => (
        <span className={styles.state}>
          <span className={styles.chips}>
            <StateChip state={p.state} />
            {p.isAdmin ? <StatusChip tone="info">{PEOPLE.admin.adminChip}</StatusChip> : null}
          </span>
          {p.state === 'invited' ? <span className={styles.muted}>{invitationWords(p)}</span> : null}
        </span>
      ),
    },
    {
      id: 'actions',
      header: PEOPLE.admin.columns.actions,
      hideHeader: true,
      align: 'end',
      cell: (p) => (
        <span className={styles.rowActions}>
          {p.state === 'deactivated' || p.id === session.person.id ? null : (
            <span data-tour={rows[0]?.id === p.id ? 'people.viewas' : undefined}>
              <ViewAsButton person={{ id: p.id, displayName: p.displayName }} variant="quiet" compact />
            </span>
          )}
          <Menu label={PEOPLE.actions.menuLabel} items={actions.items(asTarget(p))} variant="quiet" size="sm" align="end" />
        </span>
      ),
    },
  ];

  const filtered = isFiltered(filters);
  const clear = (): void => setSearch({ q: undefined, department: undefined, state: undefined });
  const empty = filtered ? (
    <EmptyState
      title={PEOPLE.admin.noMatch.title}
      headingLevel={3}
      reserveRows={5}
      action={
        <Button variant="primary" onPress={clear}>
          {PEOPLE.filters.clear}
        </Button>
      }
    >
      {PEOPLE.admin.noMatch.body}
    </EmptyState>
  ) : (
    <EmptyState
      title={PEOPLE.admin.empty.title}
      headingLevel={3}
      reserveRows={5}
      action={
        <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={onAdd}>
          {PEOPLE.admin.add}
        </Button>
      }
    >
      {PEOPLE.admin.empty.body}
    </EmptyState>
  );

  return (
    <div className={styles.stack}>
      <FilterBar
        label={PEOPLE.filters.adminLabel}
        q={filters.q}
        department={filters.department}
        state={filters.state}
        showState
        departments={departments}
        onChange={setSearch}
        end={
          <Button data-tour="people.bulk" {...viewOnlyProps(viewOnly)} onPress={onAddMany}>
            {PEOPLE.admin.addMany}
          </Button>
        }
      />
      <div data-tour="people.list" className={cx(styles.listBox, 'motion-rise')}>
        {read.isError && read.data === undefined ? (
          <ListFailed onRetry={() => void read.refetch()} />
        ) : (
          <DataTable
            caption={PEOPLE.admin.caption}
            columns={columns}
            rows={rows}
            rowKey={(p) => p.id}
            rowHref={(p) => personHref(p.id)}
            loading={read.isPending}
            density="control"
            empty={empty}
          />
        )}
      </div>
      <Pager page={filters.page} pageSize={PAGE_SIZE} total={total} onPage={(page) => setSearch({ page: page <= 1 ? undefined : page })} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// A person's own page

export function PersonPage(): ReactNode {
  const { data, outOfDate } = personApi.useLoaderData();
  const { id } = personApi.useParams();
  const router = useRouter();
  const { api, session } = useWorkspace();
  const viewOnly = useViewOnly();
  const admin = session.capabilities.includes('workspace.admin');
  const adminRead = useQuery({ ...personAdminQuery(api, id), enabled: admin && data !== null });
  const row = adminRead.data?.person;
  const actions = usePersonActions({ onEdit: (target) => void router.navigate({ to: '/people', search: { view: 'admin', edit: target } }) });

  if (data === null) {
    return (
      <Page title={PEOPLE.details.title} back={PEOPLE.details.page.back}>
        <PageError>{PEOPLE.details.failed}</PageError>
      </Page>
    );
  }
  return (
    <Page
      title={data.person.displayName}
      back={PEOPLE.details.page.back}
      status={row === undefined ? undefined : <StateChip state={row.state} />}
      actions={
        admin && row !== undefined ? (
          <>
            {row.state === 'deactivated' ? null : <ViewAsButton person={{ id: row.id, displayName: row.displayName }} />}
            {row.state === 'deactivated' ? null : (
              <Button {...viewOnlyProps(viewOnly)} onPress={() => void router.navigate({ to: '/people', search: { view: 'admin', edit: row.id } })}>
                {PEOPLE.actions.edit}
              </Button>
            )}
            <Menu label={PEOPLE.actions.more} items={actions.items(asTarget(row)).filter((item) => item.id !== 'edit')} />
          </>
        ) : null
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <Card>
        <PersonBody data={data} admin={admin ? (row ?? null) : undefined} hrefOf={(target) => `/people/${target}`} />
      </Card>
      {actions.dialogs}
    </Page>
  );
}
