import type { WsPeopleAdminRow } from '@pms/contracts/api';
import { type DataTableColumn, Menu, type MenuAction } from '@pms/ui';
import type { ReactNode } from 'react';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { asTarget } from '../actions/model.ts';
import { PersonCell } from '../components/PersonCell.tsx';
import { SendChip, StateChip } from '../components/StateChips.tsx';
import { Muted, Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import { VIEW_AS } from '../../../shared/viewAs/index.ts';
import { invitationWords } from '../person/words.ts';
import { formatDate, istDateOf } from '../../../format.ts';

export interface AdminColumnsOptions {
  actions: PersonActions;
  /** The signed-in admin: no "view as" on their own row. */
  selfId: string;
  /** The first row's person, whose menu the guided tour points at (it holds "View as"). */
  firstId: string | undefined;
  /** Opens the reason dialog to view as a person; undefined where an admin cannot (already viewing as someone). */
  onViewAs?: ((person: { id: string; displayName: string }) => void) | undefined;
}

/** An invitation: how its email went, and the day it was sent (a failed one has none, so it says only that). */
function InvitationCell({ invitation }: { invitation: NonNullable<WsPeopleAdminRow['invitation']> }): ReactNode {
  const sent = invitation.sendState === 'sent' ? (invitation.lastSentAt ?? invitation.invitedAt) : null;
  return (
    <>
      <SendChip state={invitation.sendState} />
      {sent === null ? null : <Muted>{` ${formatDate(istDateOf(sent))}`}</Muted>}
    </>
  );
}

/** The admin table's columns, one line a row: the person, their address, where they sit, their state and invitation, and the row's menu. */
export function adminColumns({ actions, selfId, firstId, onViewAs }: AdminColumnsOptions): DataTableColumn<WsPeopleAdminRow>[] {
  const words = PEOPLE.admin.columns;
  const menu = (p: WsPeopleAdminRow): MenuAction[] => [
    ...(onViewAs === undefined || p.state === 'deactivated' || p.id === selfId ? [] : [{ id: 'view-as', label: VIEW_AS.button.short, onAction: () => onViewAs({ id: p.id, displayName: p.displayName }) }]),
    ...actions.items(asTarget(p)),
  ];
  return [
    { id: 'person', header: words.person, cell: (p) => <PersonCell name={p.displayName} tag={p.isAdmin ? PEOPLE.admin.adminChip : null} />, title: (p) => p.displayName, width: '16%' },
    { id: 'employeeId', header: words.employeeId, cell: (p) => <Wrap>{p.pmsEmployeeId}</Wrap>, title: (p) => p.pmsEmployeeId, width: '9%' },
    { id: 'companyCode', header: words.companyCode, cell: (p) => (p.companyCode === null ? <Muted>{PEOPLE.noValue}</Muted> : <Wrap>{p.companyCode}</Wrap>), title: (p) => p.companyCode ?? '', width: '9%' },
    { id: 'email', header: words.email, cell: (p) => <Wrap>{p.workEmail}</Wrap>, title: (p) => p.workEmail, width: '18%' },
    { id: 'department', header: words.department, cell: (p) => <Wrap>{p.department?.name ?? PEOPLE.noDepartment}</Wrap>, title: (p) => p.department?.name ?? PEOPLE.noDepartment, width: '11%' },
    { id: 'manager', header: words.manager, cell: (p) => <Wrap>{p.manager?.displayName ?? PEOPLE.noManager}</Wrap>, title: (p) => p.manager?.displayName ?? PEOPLE.noManager, width: '13%' },
    { id: 'state', header: words.state, cell: (p) => <StateChip state={p.state} />, width: '9%' },
    {
      id: 'invitation',
      header: words.invitation,
      // only a person who has not signed in has an invitation that matters; "no record" is a dash, not a state
      cell: (p) => (p.state !== 'invited' ? <Muted>{PEOPLE.admin.noInvitation.notInvited}</Muted> : p.canSignIn === false ? <Muted>{PEOPLE.admin.noCompanyAddress}</Muted> : p.invitation === null ? <Muted>{PEOPLE.admin.noInvitation.none}</Muted> : <InvitationCell invitation={p.invitation} />),
      title: (p) => (p.state !== 'invited' ? '' : p.canSignIn === false ? PEOPLE.details.cannotSignIn : invitationWords(p)),
      width: '11%',
    },
    {
      id: 'actions',
      header: words.actions,
      hideHeader: true,
      align: 'end',
      // 4%, not less: at 1440 a narrower cell clips the menu button's focus ring (e2e focus-ring.spec.ts)
      width: '4%',
      cell: (p) => (
        <span data-tour={firstId === p.id ? 'people.viewas' : undefined}>
          <Menu kind="more" label={PEOPLE.actions.menuLabel} accessibleName={`${PEOPLE.actions.menuLabel}: ${p.displayName}`} items={menu(p)} align="end" />
        </span>
      ),
    },
  ];
}
