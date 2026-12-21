// The departments, for an admin: a table of them with their parent, head and people, in a card that pages. Adding one is the page header's action. Adding and editing are in the dialog (./DepartmentDialog.tsx), opened by the address (`?dept=new`, `?dept=<id>`). The
// whole list is read at once, so the pages are cut here.
import type { PilotCheckin, PilotPeriod, WsPeopleDepartment } from '@pms/contracts/api';
import { Button, Pager, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { PRODUCT } from '../../../routing/product.ts';
import { departmentPeriodsQuery, PILOT_READS, setDepartmentDefaults } from '../../../shared/pilotKpis.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { useWrite } from '../../../shared/write.ts';
import { Dash } from '../../_kit/dash.tsx';
import { TableCard } from '../components/TableCard.tsx';
import { PEOPLE } from '../copy.ts';
import { PAGE_SIZE, sfQuestionsQuery } from '../queries.ts';
import { departmentColumns } from './columns.tsx';
import { type SfTarget, SfQuestionsDrawer } from './SfQuestionsDrawer.tsx';

export interface DepartmentsViewProps {
  departments: readonly WsPeopleDepartment[];
  /** The address of the directory filtered to a department. */
  peopleHref: (departmentId: string) => string;
  /** The address that opens a department's dialog: the row's link. */
  editHref: (departmentId: string) => string;
}

const PAGER = {
  range: (from: number, to: number, total: number): string => (total === 0 ? '' : PEOPLE.pager.shown(from, to, total)),
  previous: PEOPLE.pager.previous,
  next: PEOPLE.pager.next,
  first: PEOPLE.pager.first,
  last: PEOPLE.pager.last,
};

export function DepartmentsView({ departments, peopleHref, editHref }: DepartmentsViewProps): ReactNode {
  const words = PEOPLE.departments;
  const [start, setStart] = useState(0);
  // the pilot's column: each department's default KPI period, for an admin to see and change (never read in the full product)
  const { api } = useWorkspace();
  const viewOnly = useViewOnly();
  const periods = useQuery({ ...departmentPeriodsQuery(api), enabled: PRODUCT === 'pilot' });
  const byId = new Map((periods.data?.items ?? []).map((item) => [item.department.id, item.period]));
  const checkinById = new Map((periods.data?.items ?? []).map((item) => [item.department.id, item.checkin]));
  const setPeriod = useWrite((client, variables: { id: string; period: PilotPeriod; name: string }, idempotencyKey) => setDepartmentDefaults(client, variables.id, { period: variables.period }, idempotencyKey), {
    invalidates: PILOT_READS,
    onDone: (_data, variables) => void toast.success(words.period.saved(variables.name)),
  });
  const setCheckin = useWrite((client, variables: { id: string; checkin: PilotCheckin; name: string }, idempotencyKey) => setDepartmentDefaults(client, variables.id, { checkin: variables.checkin }, idempotencyKey), {
    invalidates: PILOT_READS,
    onDone: (_data, variables) => void toast.success(words.checkin.saved(variables.name)),
  });
  // the pilot's self feedback questions (decision P10): each department's set, and the drawer that edits one (a department's, or the company's with `id` null)
  const sfq = useQuery({ ...sfQuestionsQuery(api), enabled: PRODUCT === 'pilot' });
  const setOf = new Map((sfq.data?.departments ?? []).map((item) => [item.department.id, item]));
  const [drawer, setDrawer] = useState<{ target: SfTarget; isOpen: boolean }>({ target: { id: null, name: '' }, isOpen: false });
  const openDrawer = (target: SfTarget): void => setDrawer({ target, isOpen: true });
  // a department removed since leaves the page it was on empty: step back to the first
  const from = start >= departments.length ? 0 : start;
  return (
    <Dash>
      <TableCard
        heading={PEOPLE.cards.departments}
        info={PEOPLE.cards.info.departments}
        caption={words.caption}
        columns={departmentColumns({
          peopleHref,
          ...(PRODUCT === 'pilot'
            ? { period: { of: (id: string) => byId.get(id), set: (id: string, period: PilotPeriod) => setPeriod.mutate({ id, period, name: departments.find((d) => d.id === id)?.name ?? '' }), viewOnly } }
            : {}),
          ...(PRODUCT === 'pilot'
            ? { checkin: { of: (id: string) => checkinById.get(id), set: (id: string, checkin: PilotCheckin) => setCheckin.mutate({ id, checkin, name: departments.find((d) => d.id === id)?.name ?? '' }), viewOnly } }
            : {}),
          ...(PRODUCT === 'pilot' ? { selfFeedback: { of: (id: string) => setOf.get(id), open: (id: string) => openDrawer({ id, name: departments.find((d) => d.id === id)?.name ?? '' }) } } : {}),
        })}
        {...(PRODUCT === 'pilot'
          ? {
              actions: (
                <Button variant="quiet" size="sm" onPress={() => openDrawer({ id: null, name: '' })}>
                  {words.sfq.companyButton}
                </Button>
              ),
            }
          : {})}
        rowHref={(d) => editHref(d.id)}
        rows={departments.slice(from, from + PAGE_SIZE)}
        rowKey={(d) => d.id}
        // with no departments the company's questions, which then apply to everyone, stay reachable: the empty card's one action
        empty={departments.length === 0 ? { message: words.empty, ...(PRODUCT === 'pilot' ? { action: { label: words.sfq.companyButton, onPress: () => openDrawer({ id: null, name: '' }) } } : {}) } : undefined}
        footer={<Pager start={from} pageSize={PAGE_SIZE} total={departments.length} labels={PAGER} onChange={setStart} />}
      />
      {PRODUCT === 'pilot' ? <SfQuestionsDrawer isOpen={drawer.isOpen} target={drawer.target} sets={sfq.data} failed={sfq.isError} onClose={() => setDrawer((d) => ({ ...d, isOpen: false }))} /> : null}
    </Dash>
  );
}
