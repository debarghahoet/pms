import type { WsPeopleAdminRow } from '@pms/contracts/api';
import { type DataTableColumn, Menu } from '@pms/ui';
import { ViewAsButton } from '../../../shared/viewAs/index.ts';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { asTarget } from '../actions/model.ts';
import { PersonCell } from '../components/PersonCell.tsx';
import { StateChips } from '../components/StateChips.tsx';
import { Muted, Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import { invitationWords } from '../person/words.ts';
import styles from './list.module.css';

export interface AdminColumnsOptions {
  actions: PersonActions;
  /** The signed-in admin: no "view as" on their own row. */
  selfId: string;
  /** The first row's person, whose "view as" the guided tour points at. */
  firstId: string | undefined;
}

/** The admin table's columns: the person with their address, where they sit, their state and invitation, and the row's actions. */
export function adminColumns({ actions, selfId, firstId }: AdminColumnsOptions): DataTableColumn<WsPeopleAdminRow>[] {
  const words = PEOPLE.admin.columns;
  return [
    { id: 'person', header: words.person, cell: (p) => <PersonCell name={p.displayName} line={p.workEmail} />, width: '34%' },
    { id: 'department', header: words.department, cell: (p) => <Wrap>{p.department?.name ?? PEOPLE.noDepartment}</Wrap> },
    { id: 'manager', header: words.manager, cell: (p) => <Wrap>{p.manager?.displayName ?? PEOPLE.noManager}</Wrap> },
    {
      id: 'state',
      header: words.state,
      cell: (p) => (
        <span className={styles.state}>
          <StateChips state={p.state} isAdmin={p.isAdmin} />
          {p.state === 'invited' ? <Muted>{invitationWords(p)}</Muted> : null}
        </span>
      ),
    },
    {
      id: 'actions',
      header: words.actions,
      hideHeader: true,
      align: 'end',
      cell: (p) => (
        <span className={styles.rowActions}>
          {p.state === 'deactivated' || p.id === selfId ? null : (
            <span data-tour={firstId === p.id ? 'people.viewas' : undefined}>
              <ViewAsButton person={{ id: p.id, displayName: p.displayName }} variant="quiet" compact />
            </span>
          )}
          <Menu label={PEOPLE.actions.menuLabel} items={actions.items(asTarget(p))} variant="quiet" size="sm" align="end" />
        </span>
      ),
    },
  ];
}
